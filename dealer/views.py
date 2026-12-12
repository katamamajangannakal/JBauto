from django import forms
from django.core.paginator import Paginator
from django.db.models import Case, Count, Q, Value, When
from django.http import StreamingHttpResponse
from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction, IntegrityError
from django.http import FileResponse, HttpResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST
from .models import Pengajuan, Spk, Kuitansi, Baterai, Arsip, Riwayat

def scope(request, model):
    return model.objects.all() if request.user.is_staff else model.objects.filter(sales=request.user)

@login_required
def home(request):
    orders=scope(request,Spk).select_related("sales").order_by("-pk")
    q=request.GET.get("q","").strip()
    if q:
        orders=orders.filter(pembeli__icontains=q)
    missing = Q(hp="") | Q(alamat="") | Q(pemilik_stnk="") | Q(unit="") | Q(estimasi__isnull=True)
    status = Case(
        When(~Q(alasan_batal=""), then=Value("Batal")),
        When(diserahkan__isnull=False, then=Value("Diserahkan")),
        When(nomor_order__isnull=False, then=Value("Menunggu penyerahan")),
        When(missing, then=Value("Data kurang")), default=Value("Siap diperiksa"),
    )
    pending = scope(request,Pengajuan).filter(spk__isnull=True).order_by("-pk")
    view = request.GET.get("view")
    context = {"q":q, "pending_count":pending.count()}
    if view in ("berkas","pengajuan"):
        page = Paginator(orders if view=="berkas" else pending.select_related("sales"),50).get_page(request.GET.get("page"))
        context.update(page=page,orders=page if view=="berkas" else [],pending=page if view=="pengajuan" else [])
    else:
        statuses = dict(orders.order_by().annotate(label=status).values("label").annotate(n=Count("pk")).values_list("label","n"))
        context.update(
            orders=orders[:5],total=sum(statuses.values()),pending=pending.select_related("sales")[:5],
            ready=statuses.get("Siap diperiksa",0),delivery=statuses.get("Menunggu penyerahan",0),
            archive=orders.filter(diserahkan__isnull=False,alasan_batal="").exclude(arsip__jenis="BASTKB").count(),
            statuses=statuses,sales_counts=dict(orders.order_by().values("sales__username").annotate(n=Count("pk")).values_list("sales__username","n")),
            followup=orders.filter(missing,nomor_order__isnull=True,diserahkan__isnull=True,alasan_batal="")[:5],
            followup_count=statuses.get("Data kurang",0),
        )
    return render(request,"home.html",context)


@login_required
@require_POST
@transaction.atomic
def approve(request,pk):
    if not request.user.is_staff: raise PermissionDenied
    item=get_object_or_404(Pengajuan,pk=pk)
    order,created=Spk.objects.get_or_create(pengajuan=item,defaults={"sales":item.sales,"pembeli":item.pembeli})
    if created: Riwayat.objects.create(spk=order,petugas=request.user,tindakan="Pengajuan disetujui")
    return redirect("detail",pk=order.pk)

@login_required
def create(request):
    staff=request.user.is_staff
    model=Spk if staff else Pengajuan
    fields=["pembeli","sales"] if staff else ["pembeli"]
    form=forms.modelform_factory(model,fields=fields)(request.POST or None)
    if staff:
        form.fields["sales"].queryset=get_user_model().objects.filter(is_active=True,is_staff=False)
    if request.method=="POST" and form.is_valid():
        with transaction.atomic():
            item=form.save(commit=False)
            if not staff: item.sales=request.user
            item.save()
            if staff: Riwayat.objects.create(spk=item,petugas=request.user,tindakan="SPK dibuat")
        return redirect("detail",pk=item.pk) if staff else redirect("home")
    return render(request,"form.html",{"title":"Buat SPK" if staff else "Ajukan SPK","form":form})

@login_required
def detail(request,pk):
    item=get_object_or_404(scope(request,Spk),pk=pk)
    return render(request,"detail.html",{"item":item})

class OrderForm(forms.Form):
    nomor_order=forms.CharField(max_length=80)
    pemilik_stnk=forms.CharField(max_length=160)
    tanda_tangan=forms.BooleanField(label="Tanda tangan pemesan dan kepala cabang sudah diperiksa")
    pengecualian=forms.BooleanField(required=False,label="Saya menyetujui pengecualian untuk kolom yang masih kosong")

@login_required
@transaction.atomic
def change(request,pk,action):
    item=get_object_or_404(scope(request,Spk),pk=pk)
    staff=request.user.is_staff
    if item.alasan_batal or (action!="draf" and not staff) or (action in ("draf","order") and item.nomor_order):
        raise PermissionDenied
    if action in ("kuitansi","baterai","penyerahan") and not item.nomor_order: raise PermissionDenied
    fields={"draf":"pembeli hp alamat pemilik_stnk unit estimasi kredit rental_baterai rencana_penyerahan","penyerahan":"vin faktur diserahkan","batal":"alasan_batal","kuitansi":"nomor nominal","baterai":"seri bsa aktivasi","arsip":"jenis berkas"}
    model={"kuitansi":Kuitansi,"baterai":Baterai,"arsip":Arsip}.get(action,Spk)
    if action=="order":
        form=OrderForm(request.POST or None,initial={"pemilik_stnk":item.pemilik_stnk})
    elif action in fields:
        instance=item if model==Spk else model(spk=item)
        form=forms.modelform_factory(model,fields=fields[action].split())(request.POST or None,request.FILES or None,instance=instance)
        if action=="batal": form.fields["alasan_batal"].required=True
    else: raise PermissionDenied
    if request.method=="POST" and form.is_valid():
        if str(item.versi)!=request.POST.get("versi"):
            return HttpResponse("Berkas sudah berubah. Buka ulang sebelum menyimpan.",status=409)
        if action=="order" and item.kurang and not form.cleaned_data["pengecualian"]:
            form.add_error("pengecualian","Periksa kolom berikut: "+", ".join(item.kurang))
        elif action=="arsip" and (form.cleaned_data["berkas"].size>10*1024*1024 or form.cleaned_data["berkas"].read(5)!=b"%PDF-"):
            form.add_error("berkas","Pilih PDF hingga 10 MB.")
        else:
            try:
                with transaction.atomic():
                    if action=="order":
                        item.nomor_order=form.cleaned_data["nomor_order"]
                        item.pemilik_stnk=form.cleaned_data["pemilik_stnk"]
                    else:
                        if action=="arsip": form.cleaned_data["berkas"].seek(0)
                        form.save()
                    item.versi+=1
                    item.save()
                    Riwayat.objects.create(spk=item,petugas=request.user,tindakan=action)
                return redirect("detail",pk=pk)
            except IntegrityError: form.add_error(None,"Nomor sudah digunakan.")
    return render(request,"form.html",{"title":item.nomor+" ? "+action,"form":form,"item":item})

@login_required
def download(request,pk):
    archive=get_object_or_404(Arsip,pk=pk,spk__in=scope(request,Spk))
    return FileResponse(archive.berkas.open("rb"),as_attachment=True)

@login_required
def agenda(request):
    rows=scope(request,Spk).exclude(rencana_penyerahan=None).filter(diserahkan=None,alasan_batal="").order_by("rencana_penyerahan","pk")
    page=Paginator(rows,50).get_page(request.GET.get("page"))
    return render(request,"agenda.html",{"rows":page,"page":page})

@login_required
def laporan(request):
    from django.db.models import Count
    rows=scope(request,Spk).values("sales__username").annotate(jumlah=Count("pk")).order_by("sales__username")
    return render(request,"laporan.html",{"rows":rows})

@login_required
def export(request):
    import csv
    class Buffer:
        def write(self, text):
            return text

    def rows():
        writer=csv.writer(Buffer())
        yield "\ufeff"+writer.writerow(["SPK","Pembeli","Sales","Status","Order","VIN","Rencana penyerahan"])
        for item in scope(request,Spk).select_related("sales").order_by("pk").iterator(chunk_size=1000):
            cells=[item.nomor,item.pembeli,item.sales.username,item.status,item.nomor_order,item.vin,item.rencana_penyerahan]
            yield writer.writerow(["'"+v if isinstance(v,str) and v.lstrip().startswith(("=","+","-","@")) else v for v in cells])
    return StreamingHttpResponse(rows(),content_type="text/csv; charset=utf-8",headers={"Content-Disposition":'attachment; filename="berkas-spk.csv"'})
