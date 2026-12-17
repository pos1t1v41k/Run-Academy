
from fitparse import FitFile
from pathlib import Path
import csv
import json

FIT_PATH = Path(
    "export/2026-12-08_unpacked/25332569480_ACTIVITY.fit"
)

CSV_PATH = Path("export/2026-12-08_laps.csv")

if not FIT_PATH.exists():
    raise FileNotFoundError(FIT_PATH)

fit = FitFile(str(FIT_PATH))

laps = list(fit.get_messages("lap"))

if not laps:
    raise RuntimeError("В FIT не найдены записи lap")

# Собираем все поля, включая неизвестные
field_names = []
for lap in laps:
    for field in lap.fields:
        if field.name not in field_names:
            field_names.append(field.name)

def convert_value(value):
    if value is None:
        return ""
    if isinstance(value, (tuple, list)):
        return json.dumps(value, ensure_ascii=False, default=str)
    return str(value)

CSV_PATH.parent.mkdir(parents=True, exist_ok=True)

with CSV_PATH.open("w", newline="", encoding="utf-8-sig") as file:
    writer = csv.DictWriter(file, fieldnames=field_names)
    writer.writeheader()

    for lap in laps:
        row = {
            field.name: convert_value(field.value)
            for field in lap.fields
        }
        writer.writerow(row)

print(f"Экспорт завершён.")
print(f"Кругов: {len(laps)}")
print(f"Полей: {len(field_names)}")
print(f"Файл: {CSV_PATH.resolve()}")

# Краткая сводка для проверки
print("\nОСНОВНЫЕ ПОКАЗАТЕЛИ КРУГОВ\n")

for i, lap in enumerate(laps, start=1):
    data = {field.name: field.value for field in lap.fields}

    distance = data.get("total_distance")
    duration = data.get("total_timer_time")
    avg_hr = data.get("avg_heart_rate")
    avg_power = data.get("avg_power")
    avg_speed = data.get("enhanced_avg_speed")
    
    print(
        f"Круг {i:02d} | "
        f"Дистанция: {distance} м | "
        f"Время: {duration} с | "
        f"Пульс: {avg_hr} | "
        f"Мощность: {avg_power} Вт | "
        f"Скорость: {avg_speed} м/с"
    )
