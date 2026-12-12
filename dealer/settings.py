import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SECRET_KEY = os.environ["JBA_SECRET_KEY"]
DEBUG = False
ALLOWED_HOSTS = os.environ.get("JBA_HOSTS","localhost,127.0.0.1").split(",")
ROOT_URLCONF = "dealer.urls"
INSTALLED_APPS = ["django.contrib.admin","django.contrib.auth","django.contrib.contenttypes","django.contrib.sessions","django.contrib.messages","django.contrib.staticfiles","dealer"]
MIDDLEWARE = ["django.middleware.security.SecurityMiddleware","whitenoise.middleware.WhiteNoiseMiddleware","django.contrib.sessions.middleware.SessionMiddleware","django.middleware.common.CommonMiddleware","django.middleware.csrf.CsrfViewMiddleware","django.contrib.auth.middleware.AuthenticationMiddleware","django.contrib.messages.middleware.MessageMiddleware","django.middleware.clickjacking.XFrameOptionsMiddleware"]
TEMPLATES = [{"BACKEND":"django.template.backends.django.DjangoTemplates","APP_DIRS":True,"OPTIONS":{"context_processors":["django.template.context_processors.request","django.contrib.auth.context_processors.auth","django.contrib.messages.context_processors.messages"]}}]
ENVIRONMENT = os.environ.get("JBA_ENV", "staging")
if ENVIRONMENT not in ("staging", "production"):
    raise ValueError("JBA_ENV harus staging atau production")
DATA_DIR = ROOT / "data" / ENVIRONMENT
DATA_DIR.mkdir(parents=True, exist_ok=True)
SESSION_COOKIE_NAME = "jba_" + ENVIRONMENT + "_session"
CSRF_COOKIE_NAME = "jba_" + ENVIRONMENT + "_csrf"
DATABASES = {"default":{"ENGINE":"django.db.backends.sqlite3","NAME":DATA_DIR/"dealer.sqlite3","OPTIONS":{"transaction_mode":"IMMEDIATE"}}}
USE_TZ = True
TIME_ZONE = "Asia/Makassar"
LANGUAGE_CODE = "id"
STATIC_URL = "/static/"
STATIC_ROOT = ROOT/"staticfiles"
MEDIA_ROOT = DATA_DIR/"private"
LOGIN_URL = "/masuk/"
LOGIN_REDIRECT_URL = "/"
LOGOUT_REDIRECT_URL = "/masuk/"
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = os.environ.get("JBA_HTTPS")=="1"
AUTH_PASSWORD_VALIDATORS=[{"NAME":"django.contrib.auth.password_validation."+name} for name in ("MinimumLengthValidator","CommonPasswordValidator","NumericPasswordValidator")]
DEFAULT_AUTO_FIELD="django.db.models.BigAutoField"
