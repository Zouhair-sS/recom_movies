const express = require('express');
const { connectMongo } = require('../db');
const router = express.Router();

router.get('/stats', async (req, res) => {
  try {
    const db = await connectMongo();
    const [movies, users, ratings] = await Promise.all([
      db.collection('movies').countDocuments(),
      db.collection('users').countDocuments(),
      db.collection('ratings').countDocuments()
    ]);

    const genres = await db.collection('movies').aggregate([
      { $unwind: '$genres' },
      { $group: { _id: '$genres', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 }
    ]).toArray();

    const topMovies = await db.collection('ratings').aggregate([
      { $group: { _id: '$movieId', average: { $avg: '$rating' }, count: { $sum: 1 } } },
      { $match: { count: { $gte: 20 } } },
      { $sort: { average: -1, count: -1 } },
      { $limit: 10 },
      { $lookup: { from: 'movies', localField: '_id', foreignField: 'movieId', as: 'movie' } },
      { $unwind: '$movie' },
      { $project: { _id: 0, movieId: '$_id', title: '$movie.title',
                    average: { $round: ['$average', 2] }, count: 1 } }
    ]).toArray();

    res.json({
      movies, users, ratings,
      topGenres: genres.map(g => ({ genre: g._id, count: g.count })),
      topMovies
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;