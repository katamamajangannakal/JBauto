# Portal dealer JBA

Aplikasi Django untuk pengajuan, draf SPK, pencatatan order DMS, kuitansi, baterai dan arsip PDF privat. Akun biasa berperan sebagai sales. Akun staf menangani operasi dealer. Superuser mengelola akun melalui /akun/.

## Menjalankan staging lokal di PowerShell

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
$env:JBA_SECRET_KEY = .\.venv\Scripts\python -c "import secrets; print(secrets.token_urlsafe(64))"
.\.venv\Scripts\python manage.py migrate
.\.venv\Scripts\python manage.py createsuperuser
.\.venv\Scripts\python manage.py collectstatic --noinput
.\.venv\Scripts\python manage.py test
.\.venv\Scripts\waitress-serve --listen=127.0.0.1:8080 dealer.wsgi:application
```

Buka http://127.0.0.1:8080. Simpan JBA_SECRET_KEY di pengelola rahasia staging untuk dipakai kembali saat restart. Untuk staging di jaringan, tempatkan Waitress di belakang reverse proxy HTTPS, isi JBA_HOSTS dengan hostname staging dan set JBA_HTTPS=1. Cadangkan dealer.sqlite3 bersama folder private saat layanan berhenti. Uji pemulihan menggunakan salinan terpisah.

Folder berkas memuat bahan referensi dealer termasuk contoh identitas pelanggan. Hanya kode, aset merek dan migrasi aplikasi yang masuk Git.
