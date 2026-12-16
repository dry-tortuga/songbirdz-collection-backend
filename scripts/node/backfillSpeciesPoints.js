require("dotenv").config({ path: `.env.${process.env.NODE_ENV}` });

const DB = require("../../server/db");
const {
	backfillSpeciesPoints,
} = require("../../server/utils/backfillSpeciesPoints");

// Re-calculate and update points related to species IDing for all users
(async () => {

	// Create a new connection to the database

	const db = new DB();

	try {

		await backfillSpeciesPoints(db);

	} catch (error) {

		console.error(error);

	} finally {

		// Close the connection to the database

		await db.close();

	}

})();

function sleep(ms) {
	return new Promise((resolve) => {
		setTimeout(resolve, ms);
	});
}
