const fetchPointLogByBird = async (client, collectionId, address, birdID) => {

	try {

		// Connect to the "songbirdz" database and access the collection

		const database = client.db("songbirdz");
		const pointLogs = database.collection(collectionId);

		// Query for a matching point log for this user and bird
		const result = await pointLogs.findOne({
			address,
			bird_id: birdID,
		});

		return result;

	} catch (error) {

		console.error(error);

	}

};

module.exports = fetchPointLogByBird;
