const express = require('express');
const neo4j = require('neo4j-driver');
const { connectMongo, neo4jDriver } = require('../db');
const router = express.Router();

// Users list (for dropdowns)
router.get('/users', async (req, res) => {
  try {
    const db = await connectMongo();
    const users = await db.collection('users')
      .find({}, { projection: { _id: 0, userId: 1 } })
      .sort({ userId: 1 }).toArray();
    res.json(users.map(u => u.userId));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Latest 100 ratings of one user, with movie titles
router.get('/users/:id/ratings', async (req, res) => {
  try {
    const db = await connectMongo();
    const userId = parseInt(req.params.id);
    const ratings = await db.collection('ratings').aggregate([
      { $match: { userId } },
      { $sort: { timestamp: -1 } },
      { $limit: 100 },
      { $lookup: { from: 'movies', localField: 'movieId', foreignField: 'movieId', as: 'movie' } },
      { $unwind: '$movie' },
      { $project: { _id: 0, movieId: 1, rating: 1, timestamp: 1, title: '$movie.title' } }
    ]).toArray();
    res.json(ratings);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Add or modify a rating: body { userId, movieId, rating }
router.post('/ratings', async (req, res) => {
  const session = neo4jDriver.session();
  try {
    const userId = parseInt(req.body.userId);
    const movieId = parseInt(req.body.movieId);
    const rating = parseFloat(req.body.rating);
    if (!userId || !movieId || !(rating >= 0.5 && rating <= 5) || (rating * 2) % 1 !== 0) {
      return res.status(400).json({ error: 'Invalid userId, movieId or rating (0.5 to 5, step 0.5)' });
    }
    const db = await connectMongo();
    const movie = await db.collection('movies').findOne({ movieId });
    if (!movie) return res.status(404).json({ error: 'Movie not found' });
    const timestamp = Math.floor(Date.now() / 1000);

    // MongoDB
    await db.collection('users').updateOne(
      { userId }, { $setOnInsert: { createdAt: new Date() } }, { upsert: true });
    await db.collection('ratings').updateOne(
      { userId, movieId }, { $set: { rating, timestamp } }, { upsert: true });

    // Neo4j
    await session.run(
      `MERGE (u:User {userId: $userId})
       WITH u MATCH (m:Movie {movieId: $movieId})
       MERGE (u)-[r:RATED]->(m)
       SET r.rating = $rating, r.timestamp = $timestamp`,
      { userId: neo4j.int(userId), movieId: neo4j.int(movieId), rating, timestamp: neo4j.int(timestamp) });

    res.json({ ok: true, userId, movieId, rating });
  } catch (err) { res.status(500).json({ error: err.message }); }
  finally { await session.close(); }
});

// Delete a rating
router.delete('/ratings/:userId/:movieId', async (req, res) => {
  const session = neo4jDriver.session();
  try {
    const userId = parseInt(req.params.userId);
    const movieId = parseInt(req.params.movieId);
    const db = await connectMongo();
    await db.collection('ratings').deleteOne({ userId, movieId });
    await session.run(
      `MATCH (:User {userId: $userId})-[r:RATED]->(:Movie {movieId: $movieId}) DELETE r`,
      { userId: neo4j.int(userId), movieId: neo4j.int(movieId) });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
  finally { await session.close(); }
});

module.exports = router;