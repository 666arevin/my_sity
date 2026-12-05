#!/usr/bin/env python3
from app import app
from app.scheduler import CatalogProvider

CatalogLoader = CatalogProvider()
CatalogLoader.run_update_loop()

app.run(debug=False, host="0.0.0.0")

