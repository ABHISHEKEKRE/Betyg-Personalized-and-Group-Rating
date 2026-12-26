// Starts the backend on your own computer.
// Normally it uses the database in MONGO_URI (your Atlas database).
// With --demo it ignores MONGO_URI and runs a test database with made-up users in ./local-db.
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

async function main() {
  if (process.argv.includes('--demo')) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    const mongoose = require('mongoose');
    const { seedDemo } = require('./demo/seed');

    const dbPath = path.join(__dirname, 'local-db');
    fs.mkdirSync(dbPath, { recursive: true });
    console.log('Starting the test database. The first time, this downloads MongoDB...');
    const mongod = await MongoMemoryServer.create({
      instance: { dbPath, port: 27018, storageEngine: 'wiredTiger', launchTimeout: 60000 }
    });
    process.env.MONGO_URI = mongod.getUri('moviesApp');

    await mongoose.connect(process.env.MONGO_URI);
    await seedDemo();
    await mongoose.disconnect();

    const stop = async () => {
      await mongod.stop({ doCleanup: false }).catch(() => {});
      process.exit(0);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  }
  require('./server');
}

main().catch((error) => {
  console.error('The backend could not start:', error.message);
  process.exit(1);
});
