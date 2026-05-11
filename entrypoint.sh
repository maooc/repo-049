#!/bin/bash
set -e

echo "Checking PostgreSQL cluster..."
if [ ! -d "/var/lib/postgresql/15/main" ]; then
    echo "Creating PostgreSQL cluster..."
    pg_createcluster 15 main --start
else
    echo "PostgreSQL cluster already exists."
    pg_ctlcluster 15 main start
fi

echo "Waiting for PostgreSQL to be ready..."
for i in {1..30}; do
    if pg_isready -U postgres -h localhost -p 5432 > /dev/null 2>&1; then
        echo "PostgreSQL is ready!"
        break
    fi
    echo "Waiting for PostgreSQL... attempt $i"
    sleep 1
done

echo "Setting postgres password..."
su - postgres -c "psql -c \"ALTER USER postgres WITH PASSWORD 'postgres'\""

echo "Creating database if not exists..."
DB_EXISTS=$(su - postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname = 'bank_reconciliation'\"")
if [ "$DB_EXISTS" != "1" ]; then
    su - postgres -c "psql -c \"CREATE DATABASE bank_reconciliation\""
    echo "Database created."
else
    echo "Database already exists."
fi

echo "Running Prisma migrations..."
cd /app
npx prisma migrate deploy

echo "Running Prisma seed..."
npx prisma db seed

echo "Starting application..."
npm start
