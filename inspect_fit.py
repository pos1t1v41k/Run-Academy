
from fitparse import FitFile
from pathlib import Path

fit_path = Path("export/2026-12-08_unpacked/25332569480_ACTIVITY.fit")

if not fit_path.exists():
    raise FileNotFoundError(f"Файл не найден: {fit_path}")

fit = FitFile(str(fit_path))

print(f"Файл: {fit_path.name}")
print(f"Размер: {fit_path.stat().st_size:,} байт")
print("\nТипы записей внутри FIT:\n")

counts = {}

for message in fit.get_messages():
    name = message.name
    counts[name] = counts.get(name, 0) + 1

for name, count in sorted(counts.items()):
    print(f"{name}: {count}")

print("\nПроверка завершена.")
