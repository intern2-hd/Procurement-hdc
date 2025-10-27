from core import db
from sqlalchemy import Column, String, Text


class AppSettings(db.Model):
    __tablename__ = "AppSettings"

    setting_key = Column(String(255), primary_key=True, index=True)
    setting_value = Column(Text, nullable=False)

    def __repr__(self):
        return f"<AppSettings(setting_key='{self.setting_key}')>"
