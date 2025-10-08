import json
import logging

import requests

logger = logging.getLogger(__name__)
key = "53a905de-7115-45eb-b8dc-c778c5c61667"
api_url = "http://bhashsms.com/api/sendmsgutil.php"

user = "hairdramaco"
password = "123456"
sender = "BUZWAP"
priority = "wa"


def vendor_otp_message(otp, vendor_code, phone_number, stype="auth"):
    payload = {
        "user": user,
        "pass": password,
        "sender": sender,
        "phone": phone_number,
        "text": "hair_vendor_otp",
        "priority": priority,
        "stype": stype,
        "params": f"{otp}",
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
        "text": "po_release_with_pdf_to_vendor",
        # "text": "po_release_template_1",
        "priority": priority,
        "stype": stype,
        "params": name,
        "htype": "document",
        "url": public_url,
        # "Params": f"{name},{public_url}",
    }
    response = None
    try:
        response = requests.get(api_url, params=payload, timeout=10)
        logging.info(f"{mrid} - PO Release SMS Sent: {response.status_code}")
    except requests.exceptions.RequestException as e:
        logging.error(f"{mrid} - Error sending PO Release SMS: {e}")

    if response:
        logging.info(f"{mrid} - Response text: {response.text}")


def send_whatsapp_message(phone_number, vendor_name, rfq_id, stype="normal"):
    rfq_link = f"https://procure.hairdrama.in/auth/vendor"
    payload = {
        "user": user,
        "pass": password,
        "sender": sender,
        "phone": phone_number,
        "text": "new_rfq_notification_with_link",
        "priority": priority,
        "stype": stype,
        "params": f"{vendor_name},{rfq_id},{rfq_link}",
    }

    try:
        response = requests.get(api_url, params=payload)
        print(f"RFQ {rfq_id} - WhatsApp message sent to {vendor_name}!!!")
    except Exception as e:
        print(f"Error sending WhatsApp message for RFQ {rfq_id}: {e}")

    logging.info(f"WhatsApp API Response: {response.text}")
