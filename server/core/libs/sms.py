import json
import logging

import requests

logger = logging.getLogger(__name__)
key = "53a905de-7115-45eb-b8dc-c778c5c61667"
api_url = "http://bhashsms.com/api/sendmsgutil.php"

user="hairdramaco"
password="123456"
sender="BUZWAP"
priority="wa"


def vendor_otp_message(otp, vendor_code, phone_number, stype="auth"):
    payload = {
        "user": user,
        "pass": password,
        "sender": sender,
        "phone": phone_number,
        "text": "hair_vendor_otp",
        "priority": priority,
        "stype": stype,
        "params": f"{otp}"
    }

    try:
        response = requests.get(api_url, params=payload)
        print(f"{vendor_code} - OTP Sent!!!")
    except Exception as e:
        print("Error occurred: ", e)

    logging.info(f"{response.text}")


def po_release_sms(name, phone_number, public_url, mrid, stype="normal"):
    payload = {
        "user": user,
        "pass": password,
        "sender": sender,
        "phone": phone_number,
        "text": "po_release_template_1",
        "priority": priority,
        "stype": stype,
        "Params": f"{name},{public_url}"
    }

    try:
        response = requests.get(api_url, params=payload)
        print(f"{mrid} - PO Release SMS Sent!!!")
    except Exception as e:
        print("Error occurred: ", e)

    logging.info(f"{response.text}")
