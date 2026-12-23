"""Compatibilidad: ejecutar la prueba integral actual de Lealtad y Ventas."""
from pathlib import Path
import runpy
runpy.run_path(str(Path(__file__).with_name('loyalty_sales_ui_test.py')))
