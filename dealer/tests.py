from django.contrib.auth import get_user_model
from django.test import TestCase
from .models import Spk, Pengajuan

class DealerFlow(TestCase):
    def test_request_to_handover(self):
        users=get_user_model().objects
        sales=users.create_user("sales")
        other=users.create_user("other")
        admin=users.create_user("admin",is_staff=True)
        self.client.force_login(sales)
        self.client.post("/buat/",{"pembeli":"Pembeli Uji"})
        req=Pengajuan.objects.get()
        self.assertFalse(Spk.objects.exists())
        approve=f"/pengajuan/{req.pk}/setujui/"
        self.assertEqual(self.client.post(approve).status_code,403)
        self.client.force_login(admin)
        for _ in range(2):
            self.assertEqual(self.client.post(approve).status_code,302)
        order=Spk.objects.get()
        url=f"/spk/{order.pk}/"
        self.client.force_login(other)
        self.assertEqual(self.client.get(url).status_code,404)
        self.client.force_login(sales)
        self.assertContains(self.client.get("/"),order.nomor)
        draft={"versi":0,"pembeli":"Pembeli Uji","hp":"08000000000","alamat":"Alamat uji","unit":"Unit uji","pemilik_stnk":"Pemilik uji","estimasi":0}
        self.assertEqual(self.client.post(url+"draf/",draft).status_code,302)
        self.assertEqual(self.client.post(url+"draf/",draft).status_code,409)
        self.client.force_login(admin)
        self.assertEqual(self.client.post(url+"order/",{"versi":1,"nomor_order":"UJI-1","pemilik_stnk":"Pemilik uji","tanda_tangan":"on"}).status_code,302)
        self.assertEqual(self.client.post(url+"kuitansi/",{"versi":2,"nomor":"K-1","nominal":100}).status_code,302)
        self.assertContains(self.client.get(url),"K-1")
        self.client.force_login(sales)
        self.assertEqual(self.client.post(url+"draf/",draft).status_code,403)
