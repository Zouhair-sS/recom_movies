const express = require('express');
const neo4j = require('neo4j-driver');
const { neo4jDriver } = require('../db');
const router = express.Router();

const toNum = v => (neo4j.isInt(v) ? v.toNumber() : v);

router.get('/recommendations/:userId', async (req, res) => {
  const session = neo4jDriver.session();
  try {
    const userId = neo4j.int(parseInt(req.params.userId));

    // Collaborative filtering: find users who liked the same movies as you,
    // then recommend the movies they liked that you have not rated yet
    let result = await session.run(
      `MATCH (u:User {userId: $userId})-[r1:RATED]->(:Movie)<-[r2:RATED]-(peer:User)
       WHERE peer <> u AND r1.rating >= 4 AND r2.rating >= 4
       WITH u, peer, count(*) AS common
       ORDER BY common DESC LIMIT 30
       MATCH (peer)-[r3:RATED]->(rec:Movie)
       WHERE r3.rating >= 4 AND NOT EXISTS { (u)-[:RATED]->(rec) }
       WITH rec, count(DISTINCT peer) AS peers, avg(r3.rating) AS avgRating
       ORDER BY peers DESC, avgRating DESC
       LIMIT 10
       RETURN rec.movieId AS movieId, rec.title AS title, rec.genres AS genres, peers, avgRating`,
      { userId });

    let mode = 'collaborative';
    let recommendations = result.records.map(r => {
      const peers = toNum(r.get('peers'));
      const avg = Math.round(r.get('avgRating') * 100) / 100;
      return {
        movieId: toNum(r.get('movieId')), title: r.get('title'), genres: r.get('genres'),
        score: avg,
        reason: `${peers} user(s) with a taste similar to yours rated it highly (average ${avg}/5)`
      };
    });

    // Fallback for users with no ratings: most popular well-rated movies
    if (recommendations.length === 0) {
      mode = 'popular';
      result = await session.run(
        `MATCH (:User)-[r:RATED]->(m:Movie)
         WITH m, avg(r.rating) AS avgRating, count(r) AS n
         WHERE n >= 50
         RETURN m.movieId AS movieId, m.title AS title, m.genres AS genres, n, avgRating
         ORDER BY avgRating DESC LIMIT 10`);
      recommendations = result.records.map(r => {
        const avg = Math.round(r.get('avgRating') * 100) / 100;
        return {
          movieId: toNum(r.get('movieId')), title: r.get('title'), genres: r.get('genres'),
          score: avg,
          reason: `Popular movie (${toNum(r.get('n'))} ratings, average ${avg}/5)`
        };
      });
    }

    res.json({ userId: toNum(userId), mode, recommendations });
  } catch (err) { res.status(500).json({ error: err.message }); }
  finally { await session.close(); }
});

module.exports = router;