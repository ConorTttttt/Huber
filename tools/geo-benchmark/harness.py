"""Import benchmark-routing.py, whose file name is not a module name, once."""
import importlib.util
import sys
from pathlib import Path

SPEC = importlib.util.spec_from_file_location(
    "benchmark_routing", Path(__file__).with_name("benchmark-routing.py"))
bench = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = bench
SPEC.loader.exec_module(bench)
