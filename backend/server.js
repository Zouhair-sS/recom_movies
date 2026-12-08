require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { connectMongo, neo4jDriver } = require('./db');

const app = express();
app.use(cors());
app.use(express.json());

// The frontend files will be served by this same server
app.use(express.static(path.join(__dirname, '..', 'frontend')));
app.use('/api', require('./routes/movies'));
app.use('/api', require('./routes/ratings'));
app.use('/api', require('./routes/stats'));
app.use('/api', require('./routes/recommendations'));

// Test route: checks that both databases answer
app.get('/api/health', async (req, res) => {
  try {
    const mongo = await connectMongo();
    const movies = await mongo.collection('movies').countDocuments();
    const session = neo4jDriver.session();
    const r = await session.run('MATCH (m:Movie) RETURN count(m) AS c');
    await session.close();
    res.json({ mongoMovies: movies, neo4jMovies: r.records[0].get('c').toNumber() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));