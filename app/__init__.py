from flask import Flask
from .logger import setup_logging

# настраиваем логгер до всего остального, чтобы он работал во всех модулях
setup_logging()

app = Flask(__name__)

from . import views