import base64
import io
import json
from datetime import timezone, timedelta
import httpx
import qrcode
import structlog
from app.core.config import settings

logger = structlog.get_logger(__name__)
IST = timezone(timedelta(hours=5, minutes=30))


def _fmt_ist(dt) -> str:
    if not dt:
        return "—"
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(IST).strftime("%d %b %Y, %I:%M:%S %p IST")


def generate_qr_base64(data: str) -> str:
    """Generate a base64 PNG data URI for a scannable QR code."""
    qr = qrcode.QRCode(version=1, box_size=8, border=2)
    qr.add_data(data)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#142a20", back_color="#ffffff")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def generate_invoice_html(order, customer_name: str = "Valued Customer") -> str:
    """Build a complete printable & downloadable INR GST invoice with embedded delivery verification QR code."""
    qr_token = order.delivery_qr_token or f"VRD-QR-{order.order_number}"
    qr_src = generate_qr_base64(qr_token)
    addr = json.loads(order.shipping_address_snapshot) if order.shipping_address_snapshot else {}
    rows_html = "".join(
        f"""
        <tr>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;">{it.product_name} ({it.product_unit})</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:center;">{it.quantity}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:right;">&#8377;{float(it.unit_price):.2f}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:bold;">&#8377;{float(it.line_total):.2f}</td>
        </tr>
        """
        for it in order.items
    )
    history_rows = "".join(
        f"""
        <tr>
          <td style="padding:6px 10px;border-bottom:1px solid #f0f2f0;font-size:12px;">{sh.new_status.replace('_', ' ').title()}</td>
          <td style="padding:6px 10px;border-bottom:1px solid #f0f2f0;font-size:12px;font-family:monospace;">{_fmt_ist(sh.created_at)}</td>
          <td style="padding:6px 10px;border-bottom:1px solid #f0f2f0;font-size:12px;color:#4b5563;">{sh.reason or '—'}</td>
        </tr>
        """
        for sh in getattr(order, "status_history", []) or []
    )
    timeline_block = (
        f"""
        <div style="margin-top:24px;border-top:1px solid #dce5df;padding-top:16px;">
          <p style="margin:0 0 8px;font-size:11px;text-transform:uppercase;color:#427f5f;font-weight:bold;">Systematic Order & Delivery Timeline (IST)</p>
          <table style="width:100%;border-collapse:collapse;">
            <thead>
              <tr style="background:#f9f6ef;color:#142a20;font-size:11px;">
                <th style="padding:6px 10px;text-align:left;">Milestone</th>
                <th style="padding:6px 10px;text-align:left;">Exact Date & Time (IST)</th>
                <th style="padding:6px 10px;text-align:left;">Notes</th>
              </tr>
            </thead>
            <tbody>{history_rows}</tbody>
          </table>
        </div>
        """
        if history_rows
        else f'<p style="margin-top:16px;font-size:12px;color:#4b5563;">Ordered At: <strong>{_fmt_ist(order.created_at)}</strong></p>'
    )
    return f"""<!doctype html>
<html lang="en-IN">
<head>
  <meta charset="utf-8" />
  <title>REALONE GROCERY Tax Invoice - {order.order_number}</title>
</head>
<body style="font-family:'Plus Jakarta Sans',Arial,sans-serif;background:#fdfcf9;color:#161817;padding:32px;">
  <div style="max-width:720px;margin:0 auto;background:#ffffff;border:1px solid #dce5df;border-radius:18px;padding:32px;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #142a20;padding-bottom:20px;">
      <div>
        <h1 style="margin:0;color:#142a20;font-size:26px;">REALONE GROCERY</h1>
        <p style="margin:4px 0 0;font-size:12px;color:#427f5f;">Road No. 36, Jubilee Hills, Hyderabad, Telangana 500033</p>
        <p style="margin:2px 0 0;font-size:12px;color:#4b5563;">GSTIN: 36VERDORA001Z5 • care@verdora.in</p>
      </div>
      <div style="text-align:right;">
        <p style="margin:0;font-size:12px;text-transform:uppercase;color:#427f5f;font-weight:bold;">Tax Invoice</p>
        <p style="margin:4px 0 0;font-size:16px;font-weight:bold;">{order.order_number}</p>
        <p style="margin:2px 0 0;font-size:11px;color:#4b5563;font-family:monospace;">Ordered: {_fmt_ist(order.created_at)}</p>
        <p style="margin:2px 0 0;font-size:12px;color:#4b5563;">Status: {order.status}</p>
      </div>
    </div>

    <div style="display:flex;justify-content:space-between;gap:20px;margin:20px 0;padding:16px;background:#f9f6ef;border-radius:12px;">
      <div>
        <p style="margin:0;font-size:11px;text-transform:uppercase;color:#427f5f;font-weight:bold;">Deliver To (Hyderabad Only)</p>
        <p style="margin:4px 0 0;font-weight:bold;">{addr.get('recipient_name', customer_name)}</p>
        <p style="margin:2px 0 0;font-size:13px;">{addr.get('line1', '')} {addr.get('line2', '') or ''}</p>
        <p style="margin:2px 0 0;font-size:13px;">{addr.get('city', 'Hyderabad')}, {addr.get('state', 'Telangana')} - {addr.get('postal_code', '')}</p>
        <p style="margin:2px 0 0;font-size:12px;">Phone: {addr.get('recipient_phone', '')}</p>
      </div>
      <div style="text-align:center;">
        <img src="{qr_src}" alt="Delivery Verification QR" style="width:110px;height:110px;border:1px solid #d1d5db;border-radius:8px;" />
        <p style="margin:4px 0 0;font-size:10px;font-family:monospace;color:#142a20;font-weight:bold;">{qr_token}</p>
        <p style="margin:2px 0 0;font-size:10px;color:#4b5563;">Show QR to Delivery Partner</p>
      </div>
    </div>

    <table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:16px;">
      <thead>
        <tr style="background:#142a20;color:#ffffff;">
          <th style="padding:10px;text-align:left;">Item</th>
          <th style="padding:10px;text-align:center;">Qty</th>
          <th style="padding:10px;text-align:right;">Unit Price</th>
          <th style="padding:10px;text-align:right;">Total</th>
        </tr>
      </thead>
      <tbody>{rows_html}</tbody>
    </table>

    <div style="margin-top:20px;margin-left:auto;max-width:280px;font-size:13px;">
      <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Subtotal:</span><span>&#8377;{float(order.subtotal_amount):.2f}</span></div>
      <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Discount:</span><span>-&#8377;{float(order.discount_amount):.2f}</span></div>
      <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Delivery Charge:</span><span>&#8377;{float(order.delivery_charge):.2f}</span></div>
      <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>GST (5%):</span><span>&#8377;{float(order.tax_amount):.2f}</span></div>
      <div style="display:flex;justify-content:space-between;padding:8px 0;border-top:2px solid #142a20;font-size:16px;font-weight:bold;color:#142a20;">
        <span>Total ({order.payment_method}):</span><span>&#8377;{float(order.total_amount):.2f}</span>
      </div>
    </div>
    {timeline_block}
  </div>
</body>
</html>"""


def send_email_with_status(to_email: str, subject: str, html_body: str) -> tuple[bool, str]:
    """Send transactional email via Resend REST API or SMTP, returning (sent, detail)."""
    if settings.APP_ENV == "test":
        return False, "Skipped in test environment"
    if settings.RESEND_API_KEY:
        try:
            with httpx.Client(timeout=5.0) as client:
                resp = client.post(
                    "https://api.resend.com/emails",
                    headers={
                        "Authorization": f"Bearer {settings.RESEND_API_KEY}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "from": settings.RESEND_FROM_EMAIL,
                        "to": [to_email],
                        "subject": subject,
                        "html": html_body,
                    },
                )
                if resp.status_code in (200, 201):
                    return True, f"Email sent to {to_email} via Resend"
                err_msg = resp.json().get("message", resp.text[:200]) if resp.headers.get("content-type", "").startswith("application/json") else resp.text[:200]
                logger.warning("resend_email_failed", status=resp.status_code, body=err_msg)
                # Fall through to SMTP if configured, otherwise return exact Resend message
                if not (settings.SMTP_USER and settings.SMTP_PASSWORD):
                    return False, f"Resend error ({resp.status_code}): {err_msg}"
        except Exception as exc:
            logger.warning("resend_email_error", error=str(exc))
            if not (settings.SMTP_USER and settings.SMTP_PASSWORD):
                return False, f"Resend connection error: {exc}"

    if settings.SMTP_USER and settings.SMTP_PASSWORD:
        try:
            import smtplib
            from email.mime.text import MIMEText
            msg = MIMEText(html_body, "html", "utf-8")
            msg["Subject"] = subject
            msg["From"] = f"REALONE GROCERY <{settings.SMTP_USER}>"
            msg["To"] = to_email
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=8) as server:
                server.starttls()
                server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
                server.sendmail(settings.SMTP_USER, [to_email], msg.as_string())
            return True, f"Email sent to {to_email} via SMTP"
        except Exception as exc:
            logger.warning("smtp_email_error", error=str(exc))
            return False, f"SMTP error: {exc}"

    return False, "No email provider configured (set RESEND_API_KEY or SMTP credentials)"


def send_email_via_resend(to_email: str, subject: str, html_body: str) -> bool:
    ok, _ = send_email_with_status(to_email, subject, html_body)
    return ok
