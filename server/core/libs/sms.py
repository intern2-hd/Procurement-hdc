import json
import logging

import requests

logger = logging.getLogger(__name__)
key = "53a905de-7115-45eb-b8dc-c778c5c61667"
api_url = "http://bhashsms.com/api/sendmsgutil.php"  # Utility WA endpoint (uses WA Utility Credits)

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

    # Clean phone number — BhashSMS requires clean 10-digit Indian number without 91 or 0
    raw_digits = "".join(filter(str.isdigit, str(phone_number or "")))
    if len(raw_digits) == 12 and raw_digits.startswith("91"):
        phone_str = raw_digits[2:]
    elif len(raw_digits) == 11 and raw_digits.startswith("0"):
        phone_str = raw_digits[1:]
    else:
        phone_str = raw_digits

    if not phone_str or len(phone_str) != 10:
        print(f"[PO Release WA] ❌ MR {mrid} → SKIPPED: Invalid 10-digit phone number: '{phone_number}' (cleaned: '{phone_str}')")
        logging.warning(f"MR {mrid} - Invalid phone number for WhatsApp: {phone_number}")
        return False

    if not public_url or not (str(public_url).startswith("http://") or str(public_url).startswith("https://")):
        print(f"[PO Release WA] ❌ MR {mrid} → SKIPPED: Invalid document URL (must be full http/https link): '{public_url}'")
        logging.error(f"MR {mrid} - Invalid document URL for WhatsApp: {public_url}")
        return False

    payload = {
        "user": user,
        "pass": password,
        "sender": sender,
        "phone": phone_str,
        "text": "po_release_with_pdf_to_vendor",
        "priority": priority,
        "stype": stype,
        "params": name,
        "htype": "document",
        "url": public_url,
    }
    try:
        print(f"[PO Release WA] 📤 MR {mrid} → Sending PO PDF to '{name}' at '{phone_str}'")
        print(f"[PO Release WA] 📄 Document URL: {public_url}")
        response = requests.get(api_url, params=payload, timeout=30)
        print(f"[PO Release WA] 📥 MR {mrid} → HTTP {response.status_code} | BhashSMS Response: {response.text.strip()}")
        logging.info(f"{mrid} - PO Release SMS Sent: {response.status_code} - {response.text.strip()}")
        return response.text
    except requests.exceptions.RequestException as e:
        print(f"[PO Release WA] ❌ MR {mrid} → Request Error: {e}")
        logging.error(f"{mrid} - Error sending PO Release SMS: {e}")
        return None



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


def send_operations_report_whatsapp(
    phone_numbers=("8660043836", "7016898637"),
    image_url=None,
    period="",
    template_name="operation_report",
    stype="normal",
):
    """
    Sends the Operations & Procurement KPI report screenshot image via WhatsApp (BhashSMS).

    Approved BhashSMS Template:
      Template Name: operation_report
      Header: Image (htype=image)
      Body:
        Operations & Procurement KPI Report for {{1}}.

        Thank you,
        The Hair Drama Company
      Params: {{1}} period (e.g., "01 Sep 2026 – 07 Sep 2026")
    """
    if not image_url:
        logging.warning("send_operations_report_whatsapp: No image_url provided, skipping WhatsApp send.")
        return False

    # Sanitize phone number(s) — strip +91, non-digits, or leading 0
    def _clean_phone(raw):
        digits = "".join(filter(str.isdigit, str(raw)))
        if len(digits) == 12 and digits.startswith("91"):
            return digits[2:]
        if len(digits) == 11 and digits.startswith("0"):
            return digits[1:]
        return digits

    if isinstance(phone_numbers, (list, tuple, set)):
        target_phones = [_clean_phone(p) for p in phone_numbers if p]
    else:
        target_phones = [_clean_phone(p) for p in str(phone_numbers).split(",") if p.strip()]

    # Single parameter {{1}} for the approved template: period
    params_value = str(period).strip()

    all_success = True
    for phone_num in target_phones:
        if not phone_num:
            continue
        payload = {
            "user": user,
            "pass": password,
            "sender": sender,
            "phone": phone_num,
            "text": template_name,
            "priority": priority,
            "stype": stype,
            "params": params_value,
            "htype": "image",
            "url": image_url,
        }

        try:
            response = requests.get(api_url, params=payload, timeout=30)
            logging.info(
                f"Operations Report WhatsApp sent to {phone_num}: status {response.status_code}, response: {response.text.strip()!r}"
            )
        except Exception as e:
            logging.error(f"Error sending Operations Report WhatsApp to {phone_num}: {e}")
            all_success = False

    return all_success



def send_quality_terms_approval_link(
    vendor_name, phone_number, approval_link, mrid, po_number=None, stype="normal"
):
    """
    Sends a WhatsApp notification to the vendor containing the approval link
    for Quality & Return terms via BhashSMS API.
    Template name on BhashSMS/Meta: hdc_quality_return_terms (UTILITY - APPROVED)
    Params: {{1}} vendor_name, {{2}} po_number/mrid, {{3}} approval_link
    """
    if not vendor_name:
        vendor_name = "Vendor"

    if not po_number:
        po_number = f"PO-REQ #{mrid}"

    # Clean phone number — BhashSMS requires clean 10-digit Indian number without 91 or 0
    raw_digits = "".join(filter(str.isdigit, str(phone_number or "")))
    if len(raw_digits) == 12 and raw_digits.startswith("91"):
        phone_str = raw_digits[2:]
    elif len(raw_digits) == 11 and raw_digits.startswith("0"):
        phone_str = raw_digits[1:]
    else:
        phone_str = raw_digits

    if not phone_str or len(phone_str) != 10:
        print(f"[QualityTerms WA] ❌ MR {mrid} → SKIPPED: Invalid 10-digit phone number: '{phone_number}' (cleaned: '{phone_str}')")
        logging.warning(f"MR {mrid} - Invalid phone number for Quality Terms WhatsApp: {phone_number}")
        return False

    payload = {
        "user": user,
        "pass": password,
        "sender": sender,
        "phone": phone_str,
        "text": "hdc_terms_acceptance",  # ← APPROVED Utility template on BhashSMS
        "priority": priority,
        "stype": stype,
        "params": f"{vendor_name},{po_number},{approval_link}",
    }

    try:
        response = requests.get(api_url, params=payload, timeout=30)
        # Log the full request URL so you can debug exactly what was sent
        print(f"[QualityTermsWA] MR {mrid} -> Request URL: {response.url}")
        print(f"[QualityTermsWA] MR {mrid} -> BhashSMS Response: {response.text}")
        logging.info(
            f"MR {mrid} - Quality Terms WA sent to {vendor_name} ({phone_str}): HTTP {response.status_code}"
        )
        logging.info(f"MR {mrid} - BhashSMS Response: {response.text}")
        return response.text
    except Exception as e:
        logging.error(
            f"MR {mrid} - Error sending Quality Terms WhatsApp to {vendor_name}: {e}"
        )
        return None


def send_accepted_terms_pdf(
    name, phone_number, public_url, mrid, filename=None, stype="normal"
):
    """
    Sends the merged PO + accepted-terms PDF to the vendor via BhashSMS WhatsApp.

    Template name : hdc_po_and_terms_pdf  (UTILITY — document type)
    Header        : Document (htype=document)
    Body suggested:
        Hi {{1}}, your Purchase Order along with the accepted Quality & 
        Terms is attached. Please review and proceed.Return
        — Hair Drama Company
    Params        : {{1}} vendor_name

    Args:
        name        : Vendor display name (used as {{1}} template param)
        phone_number: Vendor phone (raw, any format — cleaned internally)
        public_url  : Publicly accessible URL of the merged PDF
        mrid        : MR id (for logging only)
        filename    : Optional display filename for the document
    """
    import os
    import urllib.parse

    if not name:
        name = "Vendor"

    # Clean phone number — BhashSMS requires 10-digit Indian number without 91/0
    raw_digits = "".join(filter(str.isdigit, str(phone_number or "")))
    if len(raw_digits) == 12 and raw_digits.startswith("91"):
        phone_str = raw_digits[2:]
    elif len(raw_digits) == 11 and raw_digits.startswith("0"):
        phone_str = raw_digits[1:]
    else:
        phone_str = raw_digits

    if not phone_str or len(phone_str) != 10:
        print(
            f"[AcceptedTermsWA] [ERROR] MR {mrid} -> SKIPPED: Invalid phone '{phone_number}' "
            f"(cleaned: '{phone_str}')"
        )
        logging.warning(
            f"MR {mrid} - Invalid phone number for accepted-terms WhatsApp: {phone_number}"
        )
        return False

    if not public_url or not (
        str(public_url).startswith("http://") or str(public_url).startswith("https://")
    ):
        print(
            f"[AcceptedTermsWA] [ERROR] MR {mrid} -> SKIPPED: Invalid document URL: '{public_url}'"
        )
        logging.error(
            f"MR {mrid} - Invalid document URL for accepted-terms WhatsApp: {public_url}"
        )
        return False

    if not filename and public_url:
        clean_url = str(public_url).split("?")[0]
        filename = os.path.basename(urllib.parse.unquote(clean_url))

    payload = {
        "user": user,
        "pass": password,
        "sender": sender,
        "phone": phone_str,
        "text": "hdc_po_and_terms_pdf",
        "priority": priority,
        "stype": stype,
        "params": name,
        "htype": "document",
        "url": public_url,
    }
    if filename:
        payload["filename"] = filename
    try:
        print(
            f"[AcceptedTermsWA] [SEND] MR {mrid} -> Sending merged PDF to '{name}' at '{phone_str}'"
        )
        print(f"[AcceptedTermsWA] Document URL: {public_url}")
        response = requests.get(api_url, params=payload, timeout=30)
        print(
            f"[AcceptedTermsWA] [RESPONSE] MR {mrid} -> HTTP {response.status_code} | "
            f"BhashSMS: {response.text.strip()}"
        )
        logging.info(
            f"MR {mrid} - Accepted Terms WA sent: {response.status_code} - "
            f"{response.text.strip()}"
        )
        return response.text
    except requests.exceptions.RequestException as e:
        print(f"[AcceptedTermsWA] [ERROR] MR {mrid} -> Request Error: {e}")
        logging.error(f"MR {mrid} - Error sending accepted-terms WhatsApp: {e}")
        return None
