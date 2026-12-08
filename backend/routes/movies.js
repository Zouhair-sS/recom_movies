const express = require('express');
const { connectMongo } = require('../db');
const router = express.Router();

// List movies: /api/movies?search=toy&genre=Action&page=1
router.get('/movies', async (req, res) => {
  try {
    const db = await connectMongo();
    const { search, genre } = req.query;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = 20;

    const filter = {};
    if (search) {
      const safe = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.title = { $regex: safe, $options: 'i' };
    }
    if (genre) filter.genres = genre;

    const total = await db.collection('movies').countDocuments(filter);
    const movies = await db.collection('movies')
      .find(filter, { projection: { _id: 0 } })
      .sort({ movieId: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray();

    res.json({ total, page, pages: Math.ceil(total / limit), movies });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// All genres (for the filter dropdown)
router.get('/genres', async (req, res) => {
  try {
    const db = await connectMongo();
    const genres = await db.collection('movies').distinct('genres');
    res.json(genres.sort());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// One movie with its average rating
router.get('/movies/:id', async (req, res) => {
  try {
    const db = await connectMongo();
    const id = parseInt(req.params.id);
    const movie = await db.collection('movies')
      .findOne({ movieId: id }, { projection: { _id: 0 } });
    if (!movie) return res.status(404).json({ error: 'Movie not found' });

    const stats = await db.collection('ratings').aggregate([
      { $match: { movieId: id } },
      { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } }
    ]).toArray();

    movie.averageRating = stats[0] ? Math.round(stats[0].average * 100) / 100 : null;
    movie.ratingsCount = stats[0] ? stats[0].count : 0;
    res.json(movie);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;