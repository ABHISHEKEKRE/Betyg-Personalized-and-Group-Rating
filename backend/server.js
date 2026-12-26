const mongoose = require('mongoose');

require('dotenv').config();

const missing = ['MONGO_URI', 'JWTSECRET'].filter((name) => !process.env[name]);
if (missing.length > 0) {
    console.error(`Missing environment variables: ${missing.join(', ')}`);
    process.exit(1);
}

const app = require('./app');
const allowSameTitles = require('./starter/utils/movieIndexes');
const { startImports } = require('./starter/utils/importRunner');

mongoose.connect(process.env.MONGO_URI)
    .then(() => console.log("Db connection successful"))
    .catch((err) => {
        console.error('Could not connect to MongoDB:', err.message);
        process.exit(1);
    })
    .then(allowSameTitles)
    .catch((err) => console.error('Films with the same title cannot be told apart yet:', err.message))
    .then(startImports);

// Render sets PORT itself
const port = process.env.PORT || 3000;
app.listen(port, () => {
    console.log(`App running on port ${port}...`);
});
