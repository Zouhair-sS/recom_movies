require('dotenv').config();
const { MongoClient } = require('mongodb');
const neo4j = require('neo4j-driver');

// MongoDB: one shared client, opened once and reused
const mongoClient = new MongoClient(process.env.MONGO_URI);
let mongoDb;

async function connectMongo() {
  if (!mongoDb) {
    await mongoClient.connect();
    mongoDb = mongoClient.db(process.env.MONGO_DB);
  }
  return mongoDb;
}

// Neo4j: one shared driver, sessions are opened per query
const neo4jDriver = neo4j.driver(
  process.env.NEO4J_URI,
  neo4j.auth.basic(process.env.NEO4J_USER, process.env.NEO4J_PASSWORD)
);

module.exports = { connectMongo, neo4jDriver };