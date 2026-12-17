
import json
import subprocess
import shutil
import zipfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
EXPORT = ROOT / "export"
KEY_FILE = ROOT / "garmin_api_key.txt"

MONTHS = {
    "October": EXPORT / "activities_october.json",
    "November": EXPORT / "activities_november.json",
}

# Дополнительная запись со второй страницы ноября
EXTRA_NOVEMBER_IDS = [24938610233]


def read_json(path):
    raw = path.read_bytes()
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        return json.loads(raw.decode("utf-16"))
    return json.loads(raw.decode("utf-8-sig"))


def get_ids(path):
    activities = read_json(path)
    return list(dict.fromkeys(
        int(item["activityId"])
        for item in activities
        if item.get("activityId")
    ))


def download_month(month, json_path):
    ids = get_ids(json_path)

    if month == "November":
        ids = list(dict.fromkeys(ids + EXTRA_NOVEMBER_IDS))

    month_dir = EXPORT / f"FIT_{month}"
    month_dir.mkdir(parents=True, exist_ok=True)

    print(f"\n{month}: найдено активностей — {len(ids)}")
    success = 0
    failed = []

    for number, activity_id in enumerate(ids, 1):
        archive = month_dir / f"{activity_id}.zip"

        print(f"[{number}/{len(ids)}] Загружаю {activity_id}...")

        result = subprocess.run(
            [
                "gc-personal",
                "--api-key-file", str(KEY_FILE),
                "activity-download",
                str(activity_id),
                "-o", str(archive),
                "--force",
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )

        if result.returncode != 0 or not archive.exists():
            print("  ОШИБКА:", result.stderr[-500:])
            failed.append(activity_id)
            continue

        try:
            with zipfile.ZipFile(archive) as z:
                fit_files = [
                    name for name in z.namelist()
                    if name.lower().endswith(".fit")
                ]

                if not fit_files:
                    raise RuntimeError("В ZIP не найден FIT")

                for fit_name in fit_files:
                    target = month_dir / Path(fit_name).name
                    target.write_bytes(z.read(fit_name))

            archive.unlink()
            success += 1
            print("  Готово")

        except Exception as error:
            print("  Ошибка распаковки:", error)
            failed.append(activity_id)

        time.sleep(1)

    fits = list(month_dir.glob("*.fit"))
    monthly_zip = EXPORT / f"{month}_FIT.zip"

    with zipfile.ZipFile(monthly_zip, "w", zipfile.ZIP_DEFLATED) as z:
        for fit in fits:
            z.write(fit, arcname=fit.name)

    print(f"\n{month}: успешно загружено {success} активностей")
    print(f"FIT-файлов в архиве: {len(fits)}")
    print(f"Архив: {monthly_zip}")

    if failed:
        print("Не удалось загрузить ID:", failed)


if shutil.which("gc-personal") is None:
    raise SystemExit(
        "Не найдена команда gc-personal. Активируй .venv и запусти снова."
    )

if not KEY_FILE.exists():
    raise SystemExit("Не найден файл garmin_api_key.txt")

EXPORT.mkdir(exist_ok=True)

for month, json_path in MONTHS.items():
    if not json_path.exists():
        print(f"Пропускаю {month}: не найден {json_path.name}")
        continue

    download_month(month, json_path)

print("\nПАКЕТНАЯ ВЫГРУЗКА ЗАВЕРШЕНА")
