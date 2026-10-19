"""Приёмник данных BLE-Caliper на ПК.

Установка:   pip install bleak
Запуск:      python receiver.py            (ищет устройство по имени)
             python receiver.py --log data.csv

Во время работы можно вводить команды (Enter после буквы):
  Z  обнулить        C  сбросить обнуление   U  мм/дюймы
  A  автоотправка    G  отправить сейчас     B  батарея    ?  статус
  Q  выход
"""
import argparse
import asyncio
import csv
import re
import sys
from datetime import datetime

from bleak import BleakClient, BleakScanner

DEVICE_NAME = "BLE-Caliper"
NUS_RX = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"  # ПК -> ESP32
NUS_TX = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"  # ESP32 -> ПК

VALUE_RE = re.compile(r"^(-?\d+\.\d+) (mm|in)$")


async def main(name: str, log_path: str | None) -> None:
    print(f"Ищу устройство «{name}»...")
    device = await BleakScanner.find_device_by_name(name, timeout=15)
    if device is None:
        sys.exit("Устройство не найдено. Проверьте питание и что оно не подключено к другому ПК.")

    log_file = open(log_path, "a", newline="", encoding="utf-8") if log_path else None
    writer = csv.writer(log_file) if log_file else None

    buffer = ""

    def on_notify(_, data: bytearray) -> None:
        nonlocal buffer
        buffer += data.decode(errors="replace")
        while "\n" in buffer:  # сообщения приходят кусками по MTU, собираем по строкам
            line, buffer = buffer.split("\n", 1)
            line = line.strip()
            if not line:
                continue
            print(line)
            match = VALUE_RE.match(line)
            if match and writer:
                writer.writerow([datetime.now().isoformat(timespec="milliseconds"),
                                 match.group(1), match.group(2)])
                log_file.flush()

    async with BleakClient(device) as client:
        print("Подключено. Введите команду (Z, C, U, A, G, B, ?) или Q для выхода.")
        await client.start_notify(NUS_TX, on_notify)

        loop = asyncio.get_running_loop()
        while client.is_connected:
            cmd = await loop.run_in_executor(None, sys.stdin.readline)
            cmd = cmd.strip().upper()
            if not cmd:
                continue
            if cmd == "Q":
                break
            await client.write_gatt_char(NUS_RX, cmd.encode())

    if log_file:
        log_file.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Приёмник BLE-Caliper")
    parser.add_argument("--name", default=DEVICE_NAME, help="имя BLE-устройства")
    parser.add_argument("--log", help="дописывать значения в CSV-файл")
    args = parser.parse_args()
    try:
        asyncio.run(main(args.name, args.log))
    except KeyboardInterrupt:
        pass
