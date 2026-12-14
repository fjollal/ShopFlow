import os

from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://shopflow:shopflow_dev@localhost:5432/shopflow",
)
