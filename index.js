// index.js

// 1. Load environment variables
require('dotenv').config();

const express = require('express');
const { Pool } = require('pg');

// 2. Setup Express App
const app = express();
const port = 3000;

// 3. Setup PostgreSQL Connection Pool
// It automatically uses the environment variables (DB_USER, DB_HOST, etc.)
const pool = new Pool();

// (We will add the /upload route later)

// 4. Add a test route to see if it's working
app.get('/', (req, res) => {
    res.send('CSV to JSON API is running!');
});

// 5. Start the server
app.listen(port, () => {
    console.log(`Server listening at http://localhost:${port}`);
});

// 6. Test the database connection
pool.query('SELECT NOW()', (err, res) => {
    if (err) {
        console.error('Error connecting to the database!', err.stack);
    } else {
        console.log('Database connected successfully at:', res.rows[0].now);
    }
});

require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');



// --- ADD THIS CODE ---

// We will build these functions in the next steps
async function processCSVAndUpload() {
    console.log('Step 3: Processing CSV and uploading to DB...');
    // (Logic for Step 3, 4, 5, 6 will go here)
    // For now, we'll just simulate success
    return Promise.resolve();
}

async function generateAgeReport() {
    console.log('Step 7: Generating age report...');
    // (Logic for Step 7 will go here)
    // For now, we'll just simulate success
    return Promise.resolve();
}

/**
 * @route POST /upload
 * @description Triggers the CSV upload, processing, and report generation.
 */
app.post('/upload', async (req, res) => {
    console.log('Received request to /upload');
    try {
        // 1. Process the file and upload to database
        await processCSVAndUpload();
        
        // 2. Generate the age report on the console
        await generateAgeReport();
        
        // 3. Send a success response
        res.status(200).json({ message: 'Upload and report generation complete.' });
    
    } catch (error) {
        // 4. Handle any errors during the process
        console.error('An error occurred during the upload process:', error);
        res.status(500).json({ message: 'An error occurred.', error: error.message });
    }
});

// --- END OF ADDED CODE ---

// (Your existing server code)
app.get('/', (req, res) => {
    res.send('CSV to JSON API is running!');
});

app.listen(port, () => {
    console.log(`Server listening at http://localhost:${port}`);
});

pool.query('SELECT NOW()', (err, res) => {
    if (err) {
        console.error('Error connecting to the database!', err.stack);
    } else {
        console.log('Database connected successfully.');
    }
});

const fs = require('fs');
const readline = require('readline');

async function processCSVAndUpload() {
    const filePath = process.env.CSV_FILE_PATH;
    const fileStream = fs.createReadStream(filePath);
    const rl = readline.createInterface({
        input: fileStream,
        crlfDelay: Infinity // Handle all line-ending types
    });

    let headers = [];
    let isFirstLine = true;
    let batch = []; // Array to hold records for batch insertion
    const batchSize = 1000; // Insert 1000 records at a time

    // Get a connection from the pool
    const client = await pool.connect();

    try {
        // Start a database transaction
        await client.query('BEGIN');

        for await (const line of rl) {
            if (isFirstLine) {
                headers = line.split(',');
                isFirstLine = false;
                continue;
            }

            const values = line.split(',');
            // 1. Transform line to nested JSON
            const parsedObject = buildNestedObject(headers, values);
            
            // 2. Map JSON to DB schema
            const dbRow = mapObjectToDbRow(parsedObject);

            batch.push(dbRow);

            if (batch.length >= batchSize) {
                // 3. Insert batch into DB
                await insertBatch(client, batch);
                batch = []; // Clear the batch
            }
        }

        // Insert any remaining records
        if (batch.length > 0) {
            await insertBatch(client, batch);
        }

        // If all successful, commit the transaction
        await client.query('COMMIT');
        console.log('Successfully uploaded all data.');

    } catch (error) {
        // If anything fails, roll back the entire transaction
        await client.query('ROLLBACK');
        console.error('Error during upload, rolling back changes:', error);
        throw error; // Re-throw error to be caught by the endpoint
    } finally {
        // Always release the client back to the pool
        client.release();
    }
}

function buildNestedObject(headers, values) {
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
        const keys = headers[i].split('.'); // e.g., 'address.line1' -> ['address', 'line1']
        let current = obj;

        // Loop through all keys except the last one
        for (let j = 0; j < keys.length - 1; j++) {
            const key = keys[j];
            // If the key doesn't exist, create it as an empty object
            if (!current[key]) {
                current[key] = {};
            }
            // Move deeper into the object
            current = current[key];
        }

        // Set the value on the deepest part
        const lastKey = keys[keys.length - 1];
        // Handle type conversion (simple example for age)
        if (headers[i] === 'age') {
            current[lastKey] = parseInt(values[i], 10);
        } else {
            current[lastKey] = values[i];
        }
    }
    return obj;
}

function mapObjectToDbRow(parsedObject) {
    // Destructure the known properties
    // Note: 'name' and 'address' are objects from the parser
    const { name, age, address, ...additional_info } = parsedObject;

    const dbRow = {
        name: `${name.firstName} ${name.lastName}`,
        age: age, // Already parsed as int
        address: address || null, // Handle cases where address might not exist
        additional_info: additional_info // The rest of the properties
    };

    // pg-format needs an array of values, not an object
    return [
        dbRow.name,
        dbRow.age,
        // Stringify JSONB fields
        JSON.stringify(dbRow.address),
        JSON.stringify(dbRow.additional_info)
    ];
}

const format = require('pg-format');

async function insertBatch(client, batch) {
    // %L escapes each value in the nested arrays, creating (val1, val2), (val3, val4), ...
    const query = format(
        'INSERT INTO public.users (name, age, address, additional_info) VALUES %L',
        batch
    );
    await client.query(query);
}

async function generateAgeReport() {
    const reportQuery = `
        WITH AgeGroups AS (
            SELECT
                CASE
                    WHEN age < 20 THEN '< 20'
                    WHEN age >= 20 AND age <= 40 THEN '20 to 40'
                    WHEN age > 40 AND age <= 60 THEN '40 to 60'
                    WHEN age > 60 THEN '> 60'
                END AS age_group
            FROM public.users
        ),
        Total AS (
            SELECT COUNT(*) AS total_count FROM public.users
        )
        SELECT
            a.age_group,
            -- Calculate percentage
            (COUNT(a.age_group) * 100.0 / t.total_count) AS percentage
        FROM AgeGroups a, Total t
        WHERE a.age_group IS NOT NULL
        GROUP BY a.age_group, t.total_count
        ORDER BY
            -- Custom sort to match the required output order
            CASE
                WHEN a.age_group = '< 20' THEN 1
                WHEN a.age_group = '20 to 40' THEN 2
                WHEN a.age_group = '40 to 60' THEN 3
                WHEN a.age_group = '> 60' THEN 4
            END;
    `;

    try {
        const { rows } = await pool.query(reportQuery);

        console.log('Age-Group % Distribution');
        console.log('---------------------------'); // Added for clarity
        
        // Map results to a dictionary for correct formatting
        const report = {
            '< 20': 0,
            '20 to 40': 0,
            '40 to 60': 0,
            '> 60': 0
        };

        for (const row of rows) {
            report[row.age_group] = parseFloat(row.percentage);
        }
        
        // Print in the required order
        console.log(`< 20      ${report['< 20'].toFixed(0)}`);
        console.log(`20 to 40  ${report['20 to 40'].toFixed(0)}`);
        console.log(`40 to 60  ${report['40 to 60'].toFixed(0)}`);
        console.log(`> 60      ${report['> 60'].toFixed(0)}`);

    } catch (error) {
        console.error('Error generating age report:', error);
    }
}