const updatePointLogByBird = async (client, collectionId, data) => {

	try {

		// Connect to the "songbirdz" database and access the collection

		const database = client.db("songbirdz");
		const pointLogs = database.collection(collectionId);

		// Update the existing document for this user and bird
		const result = await pointLogs.updateOne(
			{
				address: data.address,
				bird_id: data.bird_id,
			},
			{
				$set: {
					species_id: data.species_id,
					amount: data.amount,
					timestamp: data.timestamp,
				}
			},
		);

		// Log the updated document
		console.log(`A document was updated for address=${data.address},bird_id=${data.bird_id}`);

		return result;

	} catch (error) {

		console.error(error);

	}

};

module.exports = updatePointLogByBird;
