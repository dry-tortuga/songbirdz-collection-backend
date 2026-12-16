const { Alchemy, Network, Utils } = require("alchemy-sdk");

const sdk = require("@api/opensea");

const { processPoints, storeBirdPoints } = require("./points");

// https://docs.opensea.io/reference/list_events_by_collection

const OPENSEA_COLLECTION_SLUG = process.env.OPENSEA_COLLECTION_SLUG || "songbirdz";

// Fall back to the key embedded in the Alchemy RPC URL if it isn't set explicitly
const ALCHEMY_API_KEY =
	process.env.ALCHEMY_API_KEY ||
	process.env.BASE_NETWORK_RPC_URL?.match(/alchemy\.com\/v2\/([^/?#]+)/)?.[1];

// https://docs.alchemy.com/reference/alchemy-getassettransfers

const BLOCKS_PER_CHUNK = 302400; // ~1 week at 1 block every 2 seconds

sdk.auth(process.env.OPENSEA_PRIVATE_API_KEY);

sdk.server("https://api.opensea.io");

const alchemy = new Alchemy({
	apiKey: ALCHEMY_API_KEY,
	network: Network.BASE_MAINNET,
});

const fetchAlchemyEvents = async (afterBlock, beforeBlock, results = {}) => {

	let isLoadingMore = true;
	let nextBatchCursor = undefined;

	// Loop through each batch of transfers
	while (isLoadingMore) {

		console.log(`-------- next=${nextBatchCursor} --------`);

		const data = await alchemy.core.getAssetTransfers({
			fromBlock: afterBlock,
			toBlock: beforeBlock,
			category: ["erc721"],
			contractAddresses: [process.env.SONGBIRDZ_CONTRACT_ADDRESS],
			order: "asc", // Oldest to Newest
			withMetadata: true,
			maxCount: "0x3e8", // 1000
			pageKey: nextBatchCursor, // Key for the next page
		});

		// Loop through each event in this time period
		for (let i = 0, len = data.transfers.length; i < len; i++) {

			const event = data.transfers[i];

			let parsedHexId = Utils.hexStripZeros(event.tokenId).replace("0x", "");

			// Handle edge case of the bird with ID = 0
			if (parsedHexId === "") {
				parsedHexId = "0";
			}

			// Convert hex value to decimal value for the bird ID
			const id = parseInt(parsedHexId, 16);

			const timestamp = new Date(event.metadata.blockTimestamp);

			if (event.category !== "erc721") {
				throw new Error(`Encountered an invalid token id=${event.tokenId}!`);
			}

			if (event.erc721TokenId !== event.tokenId) {
				throw new Error(`Encountered an invalid token id=${event.tokenId}!`);
			}

			const from = event.from.toLowerCase();
			const to = event.to.toLowerCase();

			// Process the event to determine the amount of points to award
			const { pointsToAward, speciesID } = processPoints(id, from, to, {
				type: "transfer",
			});

			// Check to make sure the results include an entry for the user's address
			if (!results[to]) {
				results[to] = {};
			}

			// Check to make sure the results include an entry for the bird's ID
			if (!results[to][id]) {
				results[to][id] = {
					bird_id: id,
					species_id: speciesID,
					amount: 0,
					timestamp: null,
				};
			}

			// Only award the highest point amount earned per user per bird
			if (results[to][id].amount < pointsToAward) {

				results[to][id].species_id = speciesID;
				results[to][id].amount = pointsToAward;
				results[to][id].timestamp = timestamp;

			}

		}

		// Check the cursor for the next batch of results for this time period
		nextBatchCursor = data.pageKey;

		// If there's no next batch of results, then we're done!
		if (!nextBatchCursor) {
			isLoadingMore = false;
		}

	}

	return results;

};

const fetchOpenseaEvents = async (results = {}) => {

	let isLoadingMore = true;
	let nextBatchCursor = undefined;

	// Loop through each batch of sale events
	while (isLoadingMore) {

		console.log(`-------- next=${nextBatchCursor} --------`);

		// Fetch the events from the OpenSea API
		const { data } = await sdk.list_events_by_collection({
			collection_slug: OPENSEA_COLLECTION_SLUG,
			event_type: ["sale"],
			limit: "50",
			next: nextBatchCursor,
		});

		// Loop through each event in this time period
		for (let i = 0, len = data.asset_events.length; i < len; i++) {

			const event = data.asset_events[i];

			const id = parseInt(event.nft.identifier, 10);

			const from = event.seller.toLowerCase();
			const to = event.buyer.toLowerCase();

			const timestamp = new Date(event.event_timestamp * 1000);

			if (event.event_type !== "sale") {
				throw new Error(
					`Encountered an invalid event_type=${event.event_type}!`
				);
			}

			if (event.chain !== "base") {
				throw new Error(`Encountered an invalid chain=${event.chain}!`);
			}

			if (isNaN(id)) {
				throw new Error(
					`Encountered an invalid nft.identifier=${event.nft.identifier}!`
				);
			}

			if (event.quantity !== 1) {
				throw new Error(
					`Encountered an invalid quantity=${event.quantity} for a sale!`
				);
			}

			if (event.payment.symbol !== "ETH" && event.payment.symbol !== "WETH") {
				throw new Error(
					`Encountered an invalid payment.symbol=${event.payment.symbol} for a sale!`
				);
			}

			if (event.payment.decimals !== 18) {
				throw new Error(
					`Encountered an invalid payment.decimals=${event.payment.decimals} for a sale!`
				);
			}

			// Process the event to determine the amount of points to award
			const { pointsToAward, speciesID } = processPoints(id, from, to, {
				type: "sale",
				pricePaid: parseInt(event.payment.quantity, 10),
			});

			// Check to make sure the results include an entry for the user's address
			if (!results[to]) {
				results[to] = {};
			}

			// Check to make sure the results include an entry for the bird's ID
			if (!results[to][id]) {
				results[to][id] = {
					bird_id: id,
					species_id: speciesID,
					amount: 0,
					timestamp: null,
				};
			}

			// Only award the highest point amount earned per user per bird
			if (results[to][id].amount < pointsToAward) {

				results[to][id].species_id = speciesID;
				results[to][id].amount = pointsToAward;
				results[to][id].timestamp = timestamp;

			}

		}

		// Check the cursor for the next batch of results for this time period
		nextBatchCursor = data.next;

		// If there's no next batch of results, then we're done!
		if (!nextBatchCursor) {
			isLoadingMore = false;
		}

	}

	return results;

};

const backfillSpeciesPoints = async (db, options = {}) => {

	const fromBlock = Number.isFinite(options.fromBlock)
		? Math.max(0, options.fromBlock)
		: 0;

	const latestBlock = await alchemy.core.getBlockNumber();

	let afterBlock = fromBlock;

	let result = {};

	// Fetch all ERC-721 transfers (mints, sales, and transfers) in block chunks
	while (afterBlock <= latestBlock) {

		const beforeBlock = Math.min(afterBlock + BLOCKS_PER_CHUNK, latestBlock);

		console.log(
			`-------- Fetching events from block ${afterBlock} to ${beforeBlock} --------`
		);

		result = await fetchAlchemyEvents(afterBlock, beforeBlock, result);

		afterBlock = beforeBlock + 1;

	}

	// Fetch all OpenSea sale events
	result = await fetchOpenseaEvents(result);

	console.log("---------------- Final Point Results ------------------");
	console.log(result);

	// Store the point results in the all-time ledger
	await storeBirdPoints(db, result);

	return {
		processed: true,
		lastBlock: latestBlock,
	};

};

module.exports = {
	backfillSpeciesPoints,
};
