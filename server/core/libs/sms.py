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
        logging.info(f"{response.text}")
    except Exception as e:
        print("Error occurred: ", e)


def login_link(customer_name, link, phone_number, stype="normal"):
    if not customer_name:
        customer_name = "User"
    payload = {
        "user": user,
        "pass": password,
        "sender": sender,
        "phone": phone_number,
        "text": "hair_drama_login_notification_1",
        "priority": priority,
        "stype": stype,
        "params": f"{customer_name},{link}",
    }
    try:
        response = requests.get(api_url, params=payload)
        print("DEBUG URL:", response.url)
        print(f"Link Sent!!!")
        logging.info(f"{response.text}")
    except Exception as e:
        print("Error occurred: ", e)


def po_release_sms(name, phone_number, public_url, mrid, stype="normal"):
    if not name:
        name = "Vendor"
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
    try:
        response = requests.get(api_url, params=payload, timeout=30)
        logging.info(f"{mrid} - PO Release SMS Sent: {response.status_code}")
        logging.info(f"{mrid} - Response text: {response.text}")
    except requests.exceptions.RequestException as e:
        logging.error(f"{mrid} - Error sending PO Release SMS: {e}")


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
        response = requests.get(api_url, params=payload, timeout=30)
        print(f"RFQ {rfq_id} - WhatsApp message sent to {vendor_name}!!!")
        logging.info(f"WhatsApp API Response: {response.text}")
    except Exception as e:
        print(f"Error sending WhatsApp message for RFQ {rfq_id}: {e}")


def send_payment_notification(
    phone_number,
    vendor_name,
    payment_date,
    details_list_str,
    total_amount,
    stype="normal",
):
    """
    Sends a WhatsApp notification to the vendor when a payment is processed.
    Template: payment_processed_notification
    Params: {{1}} vendor_name, {{2}} payment_date, {{3}} details_list, {{4}} total_amount
    """
    payload = {
        "user": user,
        "pass": password,
        "sender": sender,
        "phone": phone_number,
        "text": "payment_processed_notification",
        "priority": priority,
        "stype": stype,
        "params": f"{vendor_name},{payment_date},{details_list_str},{total_amount}",
    }

    try:
        response = requests.get(api_url, params=payload, timeout=30)
        logging.info(
            f"Payment Notification Sent to {vendor_name}: {response.status_code}"
        )
    except Exception as e:
        logging.error(f"Error sending Payment Notification to {vendor_name}: {e}")
