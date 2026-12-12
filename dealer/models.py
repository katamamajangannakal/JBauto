from django.conf import settings
from django.db import models
from django.core.validators import MinValueValidator

class Pengajuan(models.Model):
    sales = models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.PROTECT)
    pembeli = models.CharField(max_length=160)
    tanggal = models.DateTimeField(auto_now_add=True)

class Spk(models.Model):
    pengajuan = models.OneToOneField(Pengajuan,null=True,blank=True,on_delete=models.PROTECT)
    sales = models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.PROTECT)
    pembeli = models.CharField(max_length=160)
    hp = models.CharField(max_length=30,blank=True)
    alamat = models.TextField(blank=True)
    pemilik_stnk = models.CharField(max_length=160,blank=True)
    unit = models.CharField(max_length=160,blank=True)
    estimasi = models.PositiveBigIntegerField(null=True,blank=True)
    kredit = models.BooleanField(default=False)
    rental_baterai = models.BooleanField(default=True)
    vin = models.CharField(max_length=40,blank=True)
    nomor_order = models.CharField(max_length=80,null=True,blank=True,unique=True)
    faktur = models.CharField(max_length=80,blank=True)
    rencana_penyerahan = models.DateField(blank=True,null=True)
    diserahkan = models.DateField(blank=True,null=True)
    alasan_batal = models.TextField(blank=True)
    versi = models.PositiveIntegerField(default=0)

    @property
    def nomor(self):
        return f"V01-{self.pk:04d}"

    @property
    def status(self):
        if self.alasan_batal: return "Batal"
        if self.diserahkan: return "Diserahkan"
        if self.nomor_order: return "Menunggu penyerahan"
        return "Data kurang" if self.kurang else "Siap diperiksa"

    @property
    def kurang(self):
        return [field for field in ("hp","alamat","pemilik_stnk","unit","estimasi") if getattr(self,field) in ("",None)]

class Kuitansi(models.Model):
    spk=models.ForeignKey(Spk,on_delete=models.PROTECT)
    nomor=models.CharField(max_length=100,unique=True)
    nominal=models.PositiveBigIntegerField()

class Baterai(models.Model):
    spk=models.ForeignKey(Spk,on_delete=models.PROTECT)
    seri=models.CharField(max_length=100,unique=True)
    bsa=models.CharField(max_length=100)
    aktivasi=models.DateField()

class Arsip(models.Model):
    spk=models.ForeignKey(Spk,on_delete=models.PROTECT)
    jenis=models.CharField(max_length=30,choices=[(x,x) for x in ("SPK","BASTKB","Persetujuan rental")])
    berkas=models.FileField(upload_to="arsip/%Y/%m")
    tanggal=models.DateTimeField(auto_now_add=True)

class Riwayat(models.Model):
    spk=models.ForeignKey(Spk,on_delete=models.PROTECT)
    petugas=models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.PROTECT)
    tindakan=models.CharField(max_length=160)
    tanggal=models.DateTimeField(auto_now_add=True)
