
from fitparse import FitFile
from collections import Counter

path = "export/2026-12-08_unpacked/25332569480_ACTIVITY.fit"
fit = FitFile(path)

messages = {
    "record": [],
    "lap": [],
    "session": [],
    "event": [],
    "workout_step": [],
}

for msg in fit.get_messages():
    if msg.name in messages:
        messages[msg.name].append(msg)

for name, items in messages.items():
    print(f"\n{'=' * 50}")
    print(f"{name.upper()} — {len(items)} записей")

    if not items:
        continue

    print("Доступные поля:")
    print(", ".join(
        field.name for field in items[0].fields
    ))

    print("\nПервая запись:")
    for field in items[0].fields:
        if field.value is not None:
            print(f"  {field.name}: {field.value}")
