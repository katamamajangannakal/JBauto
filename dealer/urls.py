from django.contrib import admin
from django.contrib.auth import views as auth
from django.urls import path
from . import views

urlpatterns=[
    path("agenda/",views.agenda),path("laporan/",views.laporan),path("ekspor/",views.export),path("",views.home,name="home"),path("masuk/",auth.LoginView.as_view(template_name="login.html"),name="login"),
    path("keluar/",auth.LogoutView.as_view(),name="logout"),path("akun/",admin.site.urls),
    path("buat/",views.create,name="create"),path("pengajuan/<int:pk>/setujui/",views.approve,name="approve"),
    path("spk/<int:pk>/",views.detail,name="detail"),path("spk/<int:pk>/<str:action>/",views.change,name="change"),
    path("arsip/<int:pk>/",views.download,name="download")]
