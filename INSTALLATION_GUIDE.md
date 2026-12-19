# Installation Guide

## Prerequisites
- Python 3.11+ (tested with Python 3.12.5 & `uv`)
- Node.js 20+ & npm (tested with Node v26.13.1 & npm 11.20.0)
- PostgreSQL 15+ and Redis 7+ (optional locally; SQLite WAL and in-memory TTL fallback are built in for local development)

## 1. Backend Setup
```powershell
cd verdora/backend
uv venv .venv
uv pip install -e ".[dev]"
copy .env.example .env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
On first startup, the backend initializes the database schema and seeds `DEMO_DATA` accounts, 4 categories, 18 products, coupons, and sample orders.

## 2. Frontend Setup
```powershell
cd verdora/frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173`.
