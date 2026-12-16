const {
	DB_COLLECTION_POINT_LOGS_ALL,
	KEY_BIRD_DATA,
	SOURCE_SPECIES_DATA,
} = require("../constants");

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

const OPENSEA_CONTRACT_MINT_PRICE = parseInt("1500000000000000", 10);

const convertBirdIDtoSpeciesID = (birdID) => {

	const speciesName = KEY_BIRD_DATA[birdID]?.name;

	if (!speciesName) {
		throw new Error(`Missing species name for bird_id=${birdID}!`);
	}

	const speciesData = SOURCE_SPECIES_DATA[speciesName];

	if (!speciesData) {
		throw new Error(`Missing species record for name=${speciesName}!`);
	}

	return speciesData.id;

};

const processPoints = (id, from, to, meta = {}) => {

	const speciesID = convertBirdIDtoSpeciesID(id);

	let pointsToAward = 0;

	// Check if the transfer was related to minting (i.e. successful identification)
	if (from === ZERO_ADDRESS) {

		pointsToAward = 10;

	// Check if the sale was above the minting price
	} else if (
		meta.type === "sale" &&
		meta.pricePaid > OPENSEA_CONTRACT_MINT_PRICE
	) {

		pointsToAward = 3;

	// Otherwise, all other ERC-721 transfers are worth only 1 point
	} else {
		pointsToAward = 1;
	}

	console.log(`pointsToAward=${pointsToAward}`);

	return {
		pointsToAward,
		speciesID,
	};

};

const storePoints = async (db, pointResults) => {

	// Loop through each address in the results
	for (const address in pointResults) {

		const birdIdentificationEvents = pointResults[address];

		// Loop through each species ID event for the address in the results
		for (const speciesID in birdIdentificationEvents) {

			console.log(
				`-------- Checking for id=${speciesID} for address=${address} ---------`
			);

			const data = birdIdentificationEvents[speciesID];

			const speciesIntegerID = parseInt(speciesID, 10);
			const birdIntegerID = data.hasOwnProperty('bird_id') ? parseInt(data.bird_id, 10) : null;

			const existingLog = await db.fetchPointLog(
				DB_COLLECTION_POINT_LOGS_ALL,
				address,
				speciesIntegerID
			);

			// Check if results already include the user-species-id
			if (existingLog) {

				// Check if entry should be updated with higher point earned amount
				if (existingLog.amount < data.amount) {

					await db.updatePointLog(DB_COLLECTION_POINT_LOGS_ALL, {
						address,
						species_id: speciesIntegerID,
						bird_id: birdIntegerID,
						amount: data.amount,
						timestamp: data.timestamp,
					});

				}

			// If not, then create a new entry for the user-species-id
			} else {

				await db.createPointLog(DB_COLLECTION_POINT_LOGS_ALL, {
					address,
					species_id: speciesIntegerID,
					bird_id: birdIntegerID,
					amount: data.amount,
					timestamp: data.timestamp,
				});

			}

		}

	}

};

// Store points in the all-time ledger, awarding each user at most once per bird ID
const storeBirdPoints = async (db, pointResults) => {

	// Loop through each address in the results
	for (const address in pointResults) {

		const birdEvents = pointResults[address];

		// Loop through each bird ID event for the address in the results
		for (const birdID in birdEvents) {

			const data = birdEvents[birdID];

			const birdIntegerID = parseInt(birdID, 10);
			const speciesIntegerID = parseInt(data.species_id, 10);

			console.log(
				`-------- Checking for bird_id=${birdIntegerID} for address=${address} ---------`
			);

			const existingLog = await db.fetchPointLogByBird(
				DB_COLLECTION_POINT_LOGS_ALL,
				address,
				birdIntegerID
			);

			// Check if the user already earned points for this bird
			if (existingLog) {

				// Only update the entry if a higher point amount was earned
				if (existingLog.amount < data.amount) {

					await db.updatePointLogByBird(DB_COLLECTION_POINT_LOGS_ALL, {
						address,
						bird_id: birdIntegerID,
						species_id: speciesIntegerID,
						amount: data.amount,
						timestamp: data.timestamp,
					});

				}

			// If not, then create a new entry for the user-bird-id
			} else {

				await db.createPointLog(DB_COLLECTION_POINT_LOGS_ALL, {
					address,
					bird_id: birdIntegerID,
					species_id: speciesIntegerID,
					amount: data.amount,
					timestamp: data.timestamp,
				});

			}

		}

	}

};

module.exports = {
	convertBirdIDtoSpeciesID,
	processPoints,
	storePoints,
	storeBirdPoints,
};
