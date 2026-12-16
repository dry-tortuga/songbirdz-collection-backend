const cron = require("node-cron");

const DB = require("../db");

const {
	backfillSpeciesPoints,
} = require("../utils/backfillSpeciesPoints");

const CHECKPOINT_COLLECTION = "cron-checkpoints";
const CHECKPOINT_ID = "backfill-point-logs-all";

// Re-process a small overlap on every run to account for chain reorgs and
// late-indexed events
const OVERLAP_BLOCKS = 43200; // 24 hours at 1 block every 2 seconds

let isRunning = false;

const runBackfill = async () => {

	if (isRunning) {

		console.log("Points backfill is already running; skipping this run.");

		return;

	}

	isRunning = true;

	console.log("---------- Running scheduled task - points backfill (hourly) ----------");

	// Create a new connection to the database
	const db = new DB();

	try {

		const database = db.client.db("songbirdz");
		const checkpoints = database.collection(CHECKPOINT_COLLECTION);

		const checkpoint = await checkpoints.findOne({ _id: CHECKPOINT_ID });

		// Start from the last checkpoint (or the very first block on the first run)
		const fromBlock = checkpoint?.lastProcessedBlock
			? Math.max(0, checkpoint.lastProcessedBlock - OVERLAP_BLOCKS)
			: 0;

		const result = await backfillSpeciesPoints(db, {
			fromBlock,
		});

		if (result.processed) {

			await checkpoints.updateOne(
				{ _id: CHECKPOINT_ID },
				{
					$set: {
						lastProcessedBlock: result.lastBlock,
						updatedAt: new Date(),
					},
				},
				{ upsert: true }
			);

			console.log(
				`Points backfill complete, i.e. through block ${result.lastBlock}`
			);

		}

	} catch (error) {

		console.error(error);

	} finally {

		// Close the connection to the database
		await db.close();

		isRunning = false;

	}

	console.log("-----------------------------------------------------------------");

};

console.log("Scheduled cronjob for 'Points Backfill' every hour");

// Run every hour at the top of the hour
cron.schedule("0 * * * *", runBackfill, {
	scheduled: true,
	timezone: "UTC",
});
