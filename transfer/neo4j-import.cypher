// Run each statement separately in Neo4j Query (database: neo4j)
CREATE CONSTRAINT movie_id IF NOT EXISTS FOR (m:Movie) REQUIRE m.movieId IS UNIQUE;
CREATE CONSTRAINT user_id IF NOT EXISTS FOR (u:User) REQUIRE u.userId IS UNIQUE;

LOAD CSV WITH HEADERS FROM 'file:///movies.csv' AS row
CALL (row) {
  MERGE (m:Movie {movieId: toInteger(row.movieId)})
  SET m.title = row.title, m.genres = split(row.genres, '|')
} IN TRANSACTIONS OF 1000 ROWS

LOAD CSV WITH HEADERS FROM 'file:///ratings.csv' AS row
CALL (row) {
  MERGE (u:User {userId: toInteger(row.userId)})
} IN TRANSACTIONS OF 5000 ROWS

LOAD CSV WITH HEADERS FROM 'file:///ratings.csv' AS row
CALL (row) {
  MATCH (u:User {userId: toInteger(row.userId)})
  MATCH (m:Movie {movieId: toInteger(row.movieId)})
  MERGE (u)-[r:RATED]->(m)
  SET r.rating = toFloat(row.rating), r.timestamp = toInteger(row.timestamp)
} IN TRANSACTIONS OF 5000 ROWS
