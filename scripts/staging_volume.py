"""Exercise an isolated staging database through the dealer WSGI application."""
import csv
import io
import os
import secrets
import sys
import time
from collections import Counter
from pathlib import Path
from tempfile import mkdtemp
from threading import Thread
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from waitress import create_server

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ["DJANGO_SETTINGS_MODULE"] = "dealer.settings"
os.environ["JBA_SECRET_KEY"] = secrets.token_urlsafe(48)
from django.conf import settings

directory = Path(mkdtemp(prefix="jba-staging-"))
settings.DATABASES["default"]["NAME"] = directory / "staging.sqlite3"
import django
django.setup()
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.db import connection
from django.test import Client
from dealer.models import Spk
from dealer.wsgi import application

def main():
    print("Staging database:", settings.DATABASES["default"]["NAME"], flush=True)
    call_command("migrate", verbosity=0)
    users = get_user_model().objects
    password = secrets.token_urlsafe(24)
    accounts = []
    for role, count in (("sales",50),("admin",10),("superadmin",1)):
        for i in range(count):
            accounts.append(users.create_user(f"{role}-{i+1:02}",password=password,
                is_staff=role!="sales",is_superuser=role=="superadmin"))
    with connection.cursor() as cur:
        cur.execute("""
            WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<1000000)
            INSERT INTO dealer_spk
            (sales_id,pembeli,hp,alamat,pemilik_stnk,unit,estimasi,kredit,rental_baterai,vin,nomor_order,
             faktur,rencana_penyerahan,diserahkan,alasan_batal,versi)
            SELECT 1+(i-1)%50,printf('Pembeli Uji %07d',i),'08000000000',
                   CASE WHEN (i/50)%5=0 THEN '' ELSE 'Alamat sintetis' END,'Pemilik Uji','Unit Uji',20000000,
                   i%2,1,'',CASE WHEN (i/50)%5 IN (2,3) THEN printf('TEST-%d',i) END,'',
                   '2027-01-01',CASE WHEN (i/50)%5=3 THEN '2027-01-01' END,
                   CASE WHEN (i/50)%5=4 THEN 'Pembatalan uji' ELSE '' END,0 FROM n
        """)
    assert Spk.objects.count()==1_000_000
    assert (users.filter(is_staff=False).count(),users.filter(is_staff=True,is_superuser=False).count(),
            users.filter(is_superuser=True).count())==(50,10,1)
    server=create_server(application,host="127.0.0.1",port=0)
    Thread(target=server.run,daemon=True).start()
    base=f"http://127.0.0.1:{server.effective_port}"
    times={}
    cases=Counter()
    try:
        for account in accounts:
            client=Client()
            assert client.login(username=account.username,password=password)
            cookie=client.cookies[settings.SESSION_COOKIE_NAME].value
            def get(path):
                return urlopen(Request(base+path,headers={"Cookie":f"{settings.SESSION_COOKIE_NAME}={cookie}"}),timeout=120)
            with get("/?view=berkas&page=2") as response:
                page=response.read().decode()
            expected_pages=20000 if account.is_staff else 400
            assert f"2 / {expected_pages}" in page
            cases["account access"]+=1
            if not account.is_staff:
                foreign=2 if account.pk==1 else 1
                try:
                    get(f"/spk/{foreign}/").close()
                except HTTPError as exc:
                    assert exc.code==404
                else:
                    raise AssertionError("Foreign record was visible")
                cases["sales isolation"]+=1
            if account.username in ("admin-01","sales-01","superadmin-01"):
                for path in ("/","/?view=berkas&page="+str(expected_pages),"/agenda/","/laporan/","/spk/1/"):
                    start=time.perf_counter()
                    with get(path) as response:
                        data=response.read()
                    assert data and len(data)<150000
                    times[account.username+" "+path]=round(time.perf_counter()-start,3)
            if account.username=="admin-01":
                with get("/ekspor/") as response:
                    records=csv.reader(io.TextIOWrapper(response,encoding="utf-8-sig"))
                    assert next(records)[0]=="SPK"
                    assert sum(1 for row in records)==1_000_000
                cases["complete million-row CSV"]+=1
    finally:
        server.close()
    print("PASS",dict(cases),times,flush=True)

if __name__=="__main__":
    main()
