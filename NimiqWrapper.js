const IS_BROWSER = new Function("try {return this===window;}catch(e){ return false;}")();

// IS_SERVICE_WORKER and IS_NODEJS are not currently used, as Nimiq doesn't easily work in a service worker so there's no point in making a distinction.
const IS_SERVICE_WORKER = new Function("try {return self instanceof ServiceWorkerGlobalScope;}catch(e){ return false;}")();
const IS_NODEJS = !IS_BROWSER && !IS_SERVICE_WORKER;
// A distinction could be made by just replacing IS_BROWSER with !IS_NODEJS in all lines after 20.


if (IS_BROWSER || IS_SERVICE_WORKER) {
	console.log("Wrapping Nimiq in JS!");
	if (!("Nimiq" in window) || !window.Nimiq) {
		alert("Nimiq.js library isn't loaded!  Is your ad blocker blocking it?");
	}
} else {
	console.log("Wrapping Nimiq in NodeJS!");
	var Nimiq = require("@nimiq/core");
}


class NimiqWrapper {
	static get ERROR_MESSAGES() {
		return {
			BAD_PARAM_TYPE : "Parameter type incompatible with function.",
			MISSING_CLASSES : "Nimiq classes not loaded yet.",
			MISSING_HUBAPI : "Nimiq Hub classes are not loaded.",
			ANOTHER_NODE : "Nimiq node is already open in another tab or window with same origin.",
			BROWSER_NOT_SUPPORTED : "Browser does not support features required for Nimiq.",
			UNKNOWN_INIT :  "Uknown error occurred during initialization.",
			BAD_FEE : "Fee must either be 0 or greater than 138 Luna.  Less than 138 Luna is treated as feeless.",
			FREE_TX_LIMIT : "Can only have 10 feeless transactions in the mempool per sender, try again later or add a fee.",
			KEYGUARD_NOT_SUPPORTED : "Keyguard cannot be used in NodeJS!",
			KEYGUARD_NOT_READY : "Keyguard not yet initialized!",
			BAD_DATA : "Invalid type for extraData option, using none.",
			BAD_ADDRESS : "Invalid type for address option, using Nimiq Burn Address.",
			UNKNOWN_STATE : "Unknown connection state occurred!",
			NO_MINER_YET : "Miner not yet initialized!"
		};
	}

	static get NIM_HTML_CODE() {
		return "&#x2B23;";
	}

	static get LUNA_HTML_CODE() {
		return "&#x263E;";
	}

	static get KEYGUARD_URLS() {
		return {
			TEST : "https://hub.nimiq-testnet.com",
			MAIN : "https://hub.nimiq.com"
		};
	}

	static get OPTIONAL_OPTION() {
		return "OPTIONAL_OPTION";
	}

	// LOG and ERROR used over console.log and console.error to allow for one to switch it out if they'd like.
	static get LOG() {
		return console.log;
	}

	static get ERROR() {
		return console.error;
	}

	static get NOOP() {
		return () => { };
	}

	static get RETURN() {
		return "RETURN_VALUE";
	}

	// Uses default Nimiq WindowDetector if greedy is true, but otherwise checks without constructing a WindowDetector object.
	// This makes it so that if this function returns false, this window won't lock everything up.
	// Remains compatible with any windows on the same origin that are using WindowDetector objects directly.
	// This is needed as NimiqWrapper doesn't wait to start the node until it's alone (which is what Nimiq.init does).
	// Instead, NimiqWrapper just fails to start the node and the function can be attempted again in the future.
	static onlyNodeForOrigin(greedy = false) {
		return new Promise((resolve, reject) => {
			if (greedy) {
				WindowDetector.get().isSingleWindow().then(resolve).catch(reject);
			} else {
				const nonce = Math.round(Math.random() * Number.MAX_SAFE_INTEGER);
				const timeout = setTimeout(() => {
					window.removeEventListener('storage', listener);
					window.addEventListener('storage', (e) => {
						if (e.key === WindowDetector.KEY_PING) {
							localStorage.setItem(WindowDetector.KEY_PONG, e.newValue);
						}
					});

					resolve(true);
				}, 500);
				const listener = (e) => {
					if (e.key === WindowDetector.KEY_PONG && e.newValue == nonce) {
						clearTimeout(timeout);
						window.removeEventListener('storage', listener);
						resolve(false);
					}
				};

				window.addEventListener('storage', listener);
				localStorage.setItem(WindowDetector.KEY_PING, nonce);
			}
		});
	}

	// Collects all options submitted using the definition.
	// Definition defines the prop's:
	// 	possible aliases, the first of which will be the property name in the returned object regardless of if the caller used an alias (names)
	// 	optionally a function to run on the value to transform it (mapOp).
	// 	optionally the values to check the user submitted value against (check).
	// 	optionally the default value (value).
	static collectOptions(submitted, definition) {
		submitted = submitted === null ? { } : submitted;
		let options = { };

		definition.forEach(def => {
			let transformer = "mapOp" in def ? def.mapOp : (v) => v;
			let propName = def.names[0];

			for (let i = 0; i < def.names.length; i++) {
				let name = def.names[i];
				if (name in submitted) {
					let value = transformer(submitted[name], name)
					if ("check" in def && !def.check.includes(value)) {
						throw 'Invalid value given for option "' + propName + '", possible values: [' + def.check.join(", ") + ']';
					} else {
						options[propName] = value;
					}

					return;
				}
			}

			if ("value" in def) {
				if (def.value != NimiqWrapper.OPTIONAL_OPTION) {
					options[propName] = def.value;
				}
			} else {
				throw 'Required option "' + propName + '" not given, possible names: [' + def.names.join(", ") + ']';
			}
		})

		return options;
	}

	static checkForFeature(featureName) {
		if (IS_BROWSER) {
			return (featureName in window) && (featureName == "Nimiq" ? "Address" in Nimiq : true);
		} else {
			// Blind optimism never hurt anyone right?  Right?
			return true;
		}
	}

	static requireNimiq() {
		if (!NimiqWrapper.checkForFeature("Nimiq")) {
			throw NimiqWrapper.ERROR_MESSAGES.MISSING_CLASSES;
		}
	}

	// Converts call into a promise if win equals NimqiWrapper.RETURN, or returns value if no promise support.
	// Otherwise it calls win if succesfull and err if an error occurs.
	// Functions that can return a straight result without promises should not use this function.
	// It's meant for asynchronous actions only.
	static promisify(call, win = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		if (NimiqWrapper.checkForFeature("Promise")) {
			let r = null;
			let caught = null;

			try {
				r = call();
			} catch (e) {
				caught = e;
			}

			if (r instanceof Promise) {
				let prom = new Promise(async (resolve, reject) => {
					if (caught) {
						reject(caught);
					}

					r.then(resolve).catch(reject);
				});

				if (win == NimiqWrapper.RETURN) {
					return prom;
				} else {
					prom.then(win).catch(err);
				}
			} else {
				if (caught) {
					err(caught);
				} else if (win == NimiqWrapper.RETURN) {
					return r;
				} else {
					win(caught);
				}
			}
		} else {
			try {
				let r = call();
				if (win == NimiqWrapper.RETURN) {
					return r;
				} else {
					win(r);
				}
			} catch (e) {
				err(e);
			}
		}
	}

	static createTransactionObject(txDetails) {
		let tx = null;

		if (txDetails.extraData) {
			tx = new Nimiq.ExtendedTransaction(
				txDetails.sender.address,
				Nimiq.Account.Type.BASIC,
				txDetails.recipient,
				Nimiq.Account.Type.BASIC,
				txDetails.value,
				txDetails.fee,
				txDetails.validAt,
				Nimiq.Transaction.Flag.NONE,
				txDetails.extraData
			);

			let keyPair = txDetails.sender._keyPair;
			let signature = Nimiq.Signature.create(
				keyPair.privateKey,
				keyPair.publicKey,
				tx.serializeContent()
			);
			let proof = Nimiq.SignatureProof.singleSig(keyPair.publicKey, signature);
			tx.proof = proof.serialize();
		} else {
			tx = txDetails.sender.createTransaction(
				txDetails.recipient,
				txDetails.value,
				txDetails.fee,
				txDetails.validAt
			);
		}

		return tx;
	}

	static createRedirectObject(v) {
		let behavior = {
			popup : false, //Use the redirects.
			url : null, //Uses the requesting url.
			data : null //No data.
		};

		if (v.popup) behavior.popup = v.popup;
		if (v.url) behavior.url = v.url;
		if (v.data) behavior.data = v.data;

		if (behavior.popup) {
			return null;
		} else {
			if (behavior.data) {
				return new HubApi.RedirectRequestBehavior(behavior.url, behavior.data);
			} else {
				return new HubApi.RedirectRequestBehavior(behavior.url);
			}
		}
	}

	constructor() {
		// keyguardOptions nad wrappedClient are for the Nimiq Hub instance.
		this.keyguardOptions = null;
		this.wrappedClient = null;

		this.wrappedNode = null;
		this.wrappedMiner = null;

		this.callbacks = [
			"consensus",
			"syncStatus",
			"peerJoined",
			"peersChanged",
			"headChanged",
			"minerState",
			"poolConnection",
			"redirectSuccess",
			"redirectFailure"
		].reduce((t, c) => {
			t[c] = NimiqWrapper.NOOP;
			return t;
		}, { });

		this.whichNetwork = "";
		this.nodeType = "";

		this.synced = false;
		this.wrappedNode = null;
	}

	// Allows for requesting a subset of any of the wrapper's features.
	getHelper(requestedProps) {
		let helper = { };

		requestedProps.forEach((prop) => {
			if (prop in this) {
				try {
					let isFunction = typeof this[prop] == "function";
					if (isFunction) {
						helper[prop] = (...args) => {
							return this[prop](...args);
						};
					} else {
						Object.defineProperty(helper, prop, {
							get : () => {
								// The use of arrow function over a normal anonymous function is on purpose to ensure proper scope.
								// Using the function keyword would cause this to point at helper.
								// But I want it to point at the wrapper object the helper is for.
								return this[prop];
							},
							set : (v) => {
								this[prop] = v;
							}
						})
					}
				} catch (e) { }
			} else {
				throw 'Unknown property requested in helper: "' + prop + '"';
			}
		});

		return helper;
	}

	get nodeReady() {
		return this.wrappedNode != null;
	}

	get hubReady() {
		return this.wrappedClient != null;
	}

	get minerReady() {
		return this.wrappedMiner != null;
	}

	get hubHelper() {
		return this.getHelper([
			"initHub",
			"hubReady",
			"requestAddress",
			"requestSignature",
			"requestTransaction",
			"getRedirectResponse"
		]);
	}

	get accountHelper() {
		return this.getHelper([
			"isValidFriendlyAddress",
			"getFriendlyAddress",
			"getAddress",
			"getBalance",
			"createWallet",
			"exportWalletTo",
			"importWalletFrom"
		]);
	}

	get transactionHelper() {
		return this.getHelper([
			"watchForTransactions",
			"sendTransaction"
		]);
	}

	get signatureHelper() {
		return this.getHelper([
			"signMessage",
			"verifyRawSignature",
			"verifyKeyguardSignature"
		]);
	}

	get minerHelper() {
		return this.getHelper([
			"initMiner",
			"startMining",
			"stopMining",
			"estimateRewardPerHour",
			"isMining",
			"hashrate",
			"poolBalance",
			"payoutBalance",
			"maxThreads",
			"minerThreads"
		]);
	}

	get utilHelper() {
		return this.getHelper([
			"convertLunaToNIM",
			"convertNIMToLuna",
			"getTransactionByHash",
			"getBlockByHash",
			"getBlockByHeight",
			"getIqonURLFor",
			"getTransactionRequestURL",
		]);
	}

	// Calling start is shorthand for registering listeners, loading classes, and initializing the node and/or hub.
	start(options = { }, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			let startOptions = NimiqWrapper.collectOptions(options, [
				{
					names : [ "initHub", "startHub", "hub" ],
					value : false
				}, {
					names : [ "justClasses", "classesOnly", "noNode" ],
					value : false
				}, {
					names : [ "initMiner", "mine", "miner" ],
					value : false
				}, {
					names : [  "classesReady", "whenLoaded" ],
					value : () => { }
				}, {
					names : [ "nodeReady", "whenReady" ],
					value : () => { }
				}, {
					names : [ "consensusCallback" ],
					value : this.callbacks.consensus
				}, {
					names : [ "syncStatusCallback" ],
					value : this.callbacks.syncStatus
				}, {
					names : [ "peerJoinedCallback" ],
					value : this.callbacks.peerJoined
				}, {
					names : [ "peersChangedCallback" ],
					value : this.callbacks.peersChanged
				}, {
					names : [ "headChangedCallback" ],
					value : this.callbacks.headChanged
				}
			]);

			if (startOptions.initHub) {
				await this.initHub(options);
			}

			this.listenForConsensus(startOptions.consensusCallback, startOptions.syncStatusCallback);
			this.listenForPeers(startOptions.peerJoinedCallback, startOptions.peersChangedCallback);
			this.listenForBlocks(startOptions.headChangedCallback);

			await this.loadClasses();
			startOptions.classesReady();

			if (!startOptions.justClasses) {
				await this.initNode(options);
				startOptions.nodeReady();

				if (startOptions.initMiner) {
					await this.initMiner(options);
				}
			}
		}, call, err);
	}

	listenForConsensus(consensusStateCallback = console.log, syncStatusCallback = NimiqWrapper.NOOP) {
		this.callbacks.consensus  = consensusStateCallback;
		this.callbacks.syncStatus = syncStatusCallback;
	}

	listenForPeers(joinedCallback = console.log, changedCallback = NimiqWrapper.NOOP) {
		this.callbacks.peerJoined   = joinedCallback;
		this.callbacks.peersChanged = changedCallback;
	}

	listenForBlocks(headChanged = console.log) {
		this.callbacks.headChanged = headChanged;
	}

	listenForMiner(stateChanged = console.log, connectionChanged = console.log) {
		this.callbacks.minerState      = stateChanged;
		this.callbacks.poolConnection = connectionChanged;
	}

	//Hub doesn't need Nimiq classes at all, hence why it's placed above loadClasses
	initHub(options = { }, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			if (!IS_BROWSER) {
				throw NimiqWrapper.ERROR_MESSAGES.KEYGUARD_NOT_SUPPORTED;
			}

			if (!NimiqWrapper.checkForFeature("HubApi")) {
				throw NimiqWrapper.ERROR_MESSAGES.MISSING_HUBAPI;
			}

			let finalOptions = NimiqWrapper.collectOptions(options, [
				{
					names : [ "appName", "name" ],
					value : "Nimiq Application"
				}, {
					names : [ "keyguardURL", "url", "network" ],
					mapOp : (v, n) => {
						// If the name was network, look up the matching url.
						// If network is provided along with keyguardURL|url then those will be used instead of looking up the url from the network value.
						if (n == "network") {
							// Make value upper case and only take first four letters.
							// If that ends up with MAIN or TEST, then a looked up url is returned.
							if (v.toUpperCase().slice(0, 4) in NimiqWrapper.KEYGUARD_URLS) {
								return NimiqWrapper.KEYGUARD_URLS[v.toUpperCase().slice(0, 4)];
							} else {
								throw 'Unknown network option (' + v + ') when initializing hub and no other keyguard url specified.';
							}
						} else {
							return v;
						}
					},
					value : NimiqWrapper.KEYGUARD_URLS.MAIN
				}, {
					names : [ "redirectBehavior", "redirect" ],
					mapOp : NimiqWrapper.createRedirectObject,
					value : null //When null, means open popup.
				}
			]);

			let onSuccess = (r, d) => this.callbacks.redirectSuccess(r, d);
			let onFailure = (e, d) => this.callbacks.redirectFailure(e, d);
			this.keyguardOptions = finalOptions;
			this.wrappedClient = new HubApi(finalOptions.keyguardURL);
			this.wrappedClient.on(HubApi.RequestType.CHOOSE_ADDRESS, onSuccess, onFailure);
			this.wrappedClient.on(HubApi.RequestType.SIGN_MESSAGE, onSuccess, onFailure);
			this.wrappedClient.on(HubApi.RequestType.CHECKOUT, onSuccess, onFailure);
		}, call, err);
	}

	getRedirectResponse(call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		// This is one of the few times NimiqWrapper.promisify is used this way.
		// In most cases, if promises aren't supported then promisify can deal with it.
		// Due to how checkRedirectResponse works, it's safest to handle manually if Promises aren't supported.
		if (NimiqWrapper.checkForFeature("Promise")) {
			return NimiqWrapper.promisify(async () => {
				if (!IS_BROWSER) {
					throw NimiqWrapper.ERROR_MESSAGES.KEYGUARD_NOT_SUPPORTED;
				}

				if (!this.wrappedClient) {
					throw NimiqWrapper.ERROR_MESSAGES.KEYGUARD_NOT_READY;
				}

				return new Promise((resolve, reject) => {
					this.callbacks.redirectSuccess = resolve;
					this.callbacks.redirectFailure = reject;
					this.wrappedClient.checkRedirectResponse();
				});
			}, call, err);
		} else {
			if (!IS_BROWSER) {
				throw NimiqWrapper.ERROR_MESSAGES.KEYGUARD_NOT_SUPPORTED;
			}

			if (!this.wrappedClient) {
				throw NimiqWrapper.ERROR_MESSAGES.KEYGUARD_NOT_READY;
			}

			this.callbacks.redirectSuccess = call;
			this.callbacks.redirectFailure = err;
			this.wrappedClient.checkRedirectResponse();
		}
	}

	requestAddress(options = { }, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			if (!IS_BROWSER) {
				throw NimiqWrapper.ERROR_MESSAGES.KEYGUARD_NOT_SUPPORTED;
			}

			if (!this.wrappedClient) {
				throw NimiqWrapper.ERROR_MESSAGES.KEYGUARD_NOT_READY;
			}

			let finalOptions = NimiqWrapper.collectOptions(options, [
				{
					names : [ "appName", "name" ],
					value : this.keyguardOptions.appName
				}, {
					names : [ "redirectBehavior", "redirect" ],
					mapOp : NimiqWrapper.createRedirectObject,
					value : this.keyguardOptions.redirectBehavior
				}
			]);

			if (finalOptions.redirectBehavior) {
				this.wrappedClient.chooseAddress(finalOptions, finalOptions.redirectBehavior);
			} else {
				return await this.wrappedClient.chooseAddress(finalOptions);
			}
		}, call, err);
	}

	requestSignature(options = { }, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			if (!IS_BROWSER) {
				throw NimiqWrapper.ERROR_MESSAGES.KEYGUARD_NOT_SUPPORTED;
			}

			if (!this.wrappedClient) {
				throw NimiqWrapper.ERROR_MESSAGES.KEYGUARD_NOT_READY;
			}

			let finalOptions = NimiqWrapper.collectOptions(options, [
				{
					names : [ "appName", "name" ],
					value : this.keyguardOptions.appName
				}, {
					names : [ "redirectBehavior", "redirect" ],
					mapOp : NimiqWrapper.createRedirectObject,
					value : this.keyguardOptions.redirectBehavior
				}, {
					names : [ "message", "data", "toSign" ],
					mapOp : v => {
						if (typeof v == "string") {
							return v;
						} else if (v instanceof Uint8Array) {
							return v;
						} else {
							return JSON.stringify(v, null, "\t");
						}
					},
					value : "Please sign this!"
				}, {
					names : [ "signer", "address", "toSign" ],
					mapOp : v => {
						return this.getFriendlyAddress(v);
					},
					value : NimiqWrapper.OPTIONAL_OPTION
				}
			]);

			if (finalOptions.redirectBehavior) {
				this.wrappedClient.signMessage(finalOptions, finalOptions.redirectBehavior);
			} else {
				return await this.wrappedClient.signMessage(finalOptions);
			}
		}, call, err);
	}

	requestTransaction(options = { }, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			if (!IS_BROWSER) {
				throw NimiqWrapper.ERROR_MESSAGES.KEYGUARD_NOT_SUPPORTED;
			}

			if (!this.wrappedClient) {
				throw NimiqWrapper.ERROR_MESSAGES.KEYGUARD_NOT_READY;
			}

			let finalOptions = NimiqWrapper.collectOptions(options, [
				{
					names : [ "appName", "name" ],
					value : this.keyguardOptions.appName
				}, {
					names : [ "redirectBehavior", "redirect" ],
					mapOp : NimiqWrapper.createRedirectObject,
					value : this.keyguardOptions.redirectBehavior
				}, {
					names : [ "shopLogoUrl", "logoURL" ],
					value : this.keyguardOptions.redirectBehavior
				}, {
					names : [ "recipient", "to", "address" ],
					mapOp : (v) => this.getFriendlyAddress(v)
				}, {
					names : [ "recipientType", "addrType" ],
					value : NimiqWrapper.OPTIONAL_OPTION
				}, {
					// Value is in number of luna.
					names : [ "value", "amount" ]
				}, {
					names : [ "sender", "from", "sendFrom", "forceFrom" ],
					mapOp : (v) => this.getFriendlyAddress(v),
					value : NimiqWrapper.OPTIONAL_OPTION
				}, {
					names : [ "forceSender", "forceFrom" ],
					check : [ true, false ],
					value : false
				}, {
					names : [ "fee", "txFee" ],
					value : NimiqWrapper.OPTIONAL_OPTION
				}, {
					names : [ "flags" ],
					value : NimiqWrapper.OPTIONAL_OPTION
				}, {
					// For Hub checkout call, validity is number of blocks this transaction is valid for.
					// Minimum value is 1, maximum is 120.  Default is 120.
					// Same as validAt = blockHeight + validityDuration
					names : [ "validityDuration", "validFor", "expiresIn" ],
					value : NimiqWrapper.OPTIONAL_OPTION
				}, {
					names : [ "extraData", "data", "message" ],
					mapOp : (v) => {
						if (typeof v == "string") {
							if (v.trim().length > 0) {
								let data = new Uint8Array(v.length);
								for (let i = 0; i < v.length; i++) {
									data[i] = v.charCodeAt(i);
								}
								return data;
							}
						}

						return v;
					},
					value : NimiqWrapper.OPTIONAL_OPTION
				}
			]);

			if (finalOptions.redirectBehavior) {
				this.wrappedClient.checkout(finalOptions, finalOptions.redirectBehavior);
			} else {
				return await this.wrappedClient.checkout(finalOptions);
			}
		}, call, err);
	}

	// All functions below loadClasses require loadClasses to be called first.
	loadClasses(call = NimiqWrapper.RETURN, err = NimiqWrapper.error) {
		return NimiqWrapper.promisify(async () => {
			if (!IS_BROWSER) {
				return;
			} else {
				if (!Nimiq._hasNativePromise() || !Nimiq._hasNativeGoodies()) {
					throw NimiqWrapper.ERROR_MESSAGES.BROWSER_NOT_SUPPORTED;
					return;
				}

				try {
					await Nimiq.load();
					console.log("Nimiq classes loaded.");
					return;
				} catch (e) {
					if (Number.isInteger(e)) {
						if (e === Nimiq.ERR_WAIT) {
							// This should be impossible to catch since we're calling load and not init.
							throw NimiqWrapper.ERROR_MESSAGES.ANOTHER_NODE;
						} else if (e === Nimiq.ERR_UNSUPPORTED) {
							throw NimiqWrapper.ERROR_MESSAGES.BROWSER_NOT_SUPPORTED;
						} else {
							throw NimiqWrapper.ERROR_MESSAGES.UNKNOWN_INIT;
						}
					} else {
						throw e;
					}
				}
			}
		}, call, err);
	}

	isValidFriendlyAddress(addr) {
		try {
			Nimiq.Address.fromUserFriendlyAddress(addr);
			return true;
		} catch (e) { }

		return false;
	}

	getAddress(obj) {
		NimiqWrapper.requireNimiq();

		if (obj instanceof Nimiq.Address) {
			return obj;
		} else if (obj instanceof Nimiq.Wallet) {
			return obj.address;
		} else if (obj instanceof Nimiq.PublicKey) {
			return obj.toAddress().toUserFriendlyAddress();
		} else if (typeof obj == "string") {
			return Nimiq.Address.fromUserFriendlyAddress(obj);
		}

		throw NimiqWrapper.ERROR_MESSAGES.BAD_PARAM_TYPE;
		return null;
	}

	getFriendlyAddress(obj) {
		return this.getAddress(obj).toUserFriendlyAddress();
	}

	getSupplyAt(block) {
		return Nimiq.Policy.supplyAfter(block);
	}

	getBlockRewardAt(block) {
		return Nimiq.Policy.blockRewardAt(block);
	}

	convertLunaToNIM(value) {
		return Nimiq.Policy.lunasToCoins(value);
	}

	convertNIMToLuna(value) {
		return Nimiq.Policy.coinsToLunas(value);
	}

	getIqonURLFor(obj, png = false, size = 0) {
		let address = this.getFriendlyAddress(obj).split(" ").join();
		if (png) {
			if (size > 0) {
				return "https://icons.mopsus.com/icon/" + address + "." + size + ".png"
			} else {
				return "https://icons.mopsus.com/icon/" + address + ".png";
			}
		} else {
			return "https://icons.mopsus.com/icon/" + address + ".svg";
		}
	}

	getTransactionRequestURL(obj, amount = 0, message = null) {
		let address = this.getFriendlyAddress(obj).split(" ").join();

		let url = "https://safe.nimiq.com/#/_new-transaction/" + address;
		url = url + "/recipient/" + amount;

		if (message) {
			url = url + message.split(" ").join("%20");
		}

		return url + "_";
	}

	createWallet() {
		return Nimiq.Wallet.generate();
	}

	importWalletFrom(what, obj, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			NimiqWrapper.requireNimiq();

			if (what == "hex") {
				let privateKey = Nimiq.PrivateKey.unserialize(Nimiq.BufferUtils.fromHex(obj.replace("0x", "")));
				let keypair = Nimiq.KeyPair.derive(privateKey);
				return new Nimiq.Wallet(keypair);
			} else if (what == "words") {
				let mnemonic = null;

				if (typeof obj == "string") {
					mnemonic = obj.split(" ");
				} else {
					mnemonic = obj;
				}

				let entropy = null;
				if (Nimiq.MnemonicUtils.getMnemonicType(mnemonic) == Nimiq.MnemonicUtils.MnemonicType.LEGACY) {
					entropy = Nimiq.MnemonicUtils.legacyMnemonicToEntropy(mnemonic);
				} else {
					entropy = Nimiq.MnemonicUtils.mnemonicToEntropy(mnemonic);
				}

				let keypair = Nimiq.KeyPair.derive(entropy);
				return new Nimiq.Wallet(keypair);
			} else if (what == "buffer") {
				return Nimiq.Wallet.loadPlain(obj);
			} else if (what == "encrypted") {
				return await Nimiq.Wallet.loadEncrypted(obj[0], obj[1]);
			}
		}, call, err);
	}

	exportWalletTo(what, obj, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			NimiqWrapper.requireNimiq();

			if (what == "hex") {
				return Nimiq.BufferUtils.toHex(obj._keyPair.privateKey.serialize());
			} else if (what == "words") {
				let wallet = Array.isArray(obj) ? obj[0] : obj;
				let legacy = Array.isArray(obj) ? obj[1] : false;
				let privateKey = wallet._keyPair.privateKey;

				if (legacy) {
					return Nimiq.MnemonicUtils.entropyToLegacyMnemonic(privateKey.serialize());
				} else {
					return Nimiq.MnemonicUtils.entropyToMnemonic(privateKey.serialize());
				}
			} else if (what == "buffer") {
				return obj.exportPlain();
			} else if (what == "encrypted") {
				return await obj[0].exportEncrypted(obj[1]);
			}
		}, call, err);
	}

	signMessage(wallet, message, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			NimiqWrapper.requireNimiq();

			let obj = {
				private : wallet._keyPair.privateKey,
				public : wallet._keyPair.publicKey,
				data : null
			};

			if (typeof message == "string") {
				obj.data = Nimiq.BufferUtils.fromAscii(txDetails.data);
			} else if (message instanceof Uint8Array) {
				obj.data = message;
			} else {
				obj.data = Nimiq.BufferUtils.fromAscii(JSON.stringify(message, null, "\t"));
			}

			return Nimiq.Signature.create(obj.private, obj.public, obj.data);
		}, call, err);
	}

	verifyRawSignature(signature, publicKey, message, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			NimiqWrapper.requireNimiq();

			if (!(signature instanceof Nimiq.Signature)) {
				signature = new Nimiq.Signature(signature);
			}

			if (!(publicKey instanceof Nimiq.PublicKey)) {
				publicKey = new Nimiq.PublicKey(publicKey);
			}

			if (typeof message == "string") {
				message = Nimiq.BufferUtils.fromUtf8(txDetails.data);
			} else if (!(message instanceof Uint8Array)) {
				message = Nimiq.BufferUtils.fromUtf8(JSON.stringify(message, null, "\t"));
			}

			return signature.verify(publicKey, message);
		}, call, err);
	}

	verifyHubSignature(signedMessage, rawMessage, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			NimiqWrapper.requireNimiq();

			if (!IS_BROWSER) {
				throw NimiqWrapper.ERROR_MESSAGES.KEYGUARD_NOT_SUPPORTED;
			}

			if (!NimiqWrapper.checkForFeature("HubApi")) {
				throw NimiqWrapper.ERROR_MESSAGES.MISSING_HubApi;
			}

			const signature = signedMessage.signature instanceof Nimiq.Signature ? signedMessage.signature : new Nimiq.Signature(signedMessage.signature);
			const publicKey = signedMessage.signerPublicKey instanceof Nimiq.PublicKey ? signedMessage.signerPublicKey : new Nimiq.PublicKey(signedMessage.signerPublicKey);

			const data = HubApi.MSG_PREFIX + rawMessage.length + rawMessage;
			const dataBytes = Nimiq.BufferUtils.fromUtf8(data);
			const hash = Nimiq.Hash.computeSha256(dataBytes);

			return signature.verify(publicKey, hash);
		}, call, err);
	}

	// All functions below initNode require initNode to be called first.
	initNode(options = { }, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			NimiqWrapper.requireNimiq();

			// Only initialize the node if a single browser window is open for this origin.
			let allAlone = await NimiqWrapper.onlyNodeForOrigin();
			if (!allAlone) {
				throw NimiqWrapper.ERROR_MESSAGES.ANOTHER_NODE;
			}

			let finalOptions = NimiqWrapper.collectOptions(options, [
				{
					names : [ "network" ],
					mapOp : (v) => v.toUpperCase().replace("NET", ""),
					check : [ "TEST", "MAIN", "DEV", "BOUNTY" ],
					value : "MAIN"
				}, {
					names : [ "type", "nodeType" ],
					mapOp : (v) => v.toUpperCase(),
					check : [ "PICO", "NANO", "LIGHT", "FULL", "DUMB-FULL" ],
					value : IS_BROWSER ? "NANO" : "LIGHT"
				}, {
					names : [ "volatile", "volatileNode" ],
					value : false
				}, {
					names : [ "dumb", "dumbNode" ],
					value : false
				}, {
					names : [ "debug", "debugMode", "revealNode" ],
					value : false
				}, {
					names : [ "connect", "shouldConnect", "dontConnect"],
					mapOp : (v, n) => {
						// If the name was dontConnect, invert the given value.
						// dontConnect = true means connect = false
						return n == "dontConnect" ? !v : v;
					},
					value : true
				}
			]);

			let instance = {};

			if (finalOptions.network == "TEST") {
				Nimiq.GenesisConfig.test();
			} else if (finalOptions.network == "MAIN") {
				Nimiq.GenesisConfig.main();
			} else if (finalOptions.network == "DEV") {
				Nimiq.GenesisConfig.dev();
			} else if (finalOptions.network == "BOUNTY") {
				Nimiq.GenesisConfig.bounty();
			} else {
				// Shouldn't be possible due to providing a check property to collectOptions
				throw "Unknown network requested: " + finalOptions.network;
			}

			// I convert the given parameter to upper case in collectOptions and then conver to lower case here.
			// This is done because I like all caps for the parameter and I didn't want to change collectOptions.
			let nodeType = finalOptions.type.toLowerCase();
			if (finalOptions.volatile) {
				nodeType = "volatile" + nodeType.slice(0, 1).toUpperCase() + nodeType.slice(1);
			}

			if (nodeType in Nimiq.Consensus) {
				if (finalOptions.dumb) {
					instance.consensus = await Nimiq.Consensus[nodeType](new Nimiq.DumbNetworkConfig());
				} else {
					instance.consensus = await Nimiq.Consensus[nodeType]();
				}
			} else {
				throw "Unknown node type requested: " + nodeType;
			}

			this.nodeType = nodeType;
			this.whichNetwork = finalOptions.network;

			instance.blockchain = instance.consensus.blockchain;
			instance.mempool = instance.consensus.mempool;
			instance.network = instance.consensus.network;
			instance.accounts = instance.blockchain.accounts;

			this.wrappedNode = instance;
			if (IS_BROWSER && finalOptions.debug) {
				window.nimiq = this.wrappedNode;
			}

			this.wrappedNode.consensus.on('syncing', () => this.callbacks.consensus("syncing"));
			this.wrappedNode.consensus.on('established', () => {
				this.synced = true;
				this.callbacks.consensus("established")
			});
			this.wrappedNode.consensus.on('lost', () => {
				this.synced = false;
				this.callbacks.consensus("lost")
			});

			this.wrappedNode.consensus.on('sync-chain-proof', () => this.callbacks.syncStatus('sync-chain-proof'));
			this.wrappedNode.consensus.on('verify-chain-proof', () => this.callbacks.syncStatus('verify-chain-proof'));
			this.wrappedNode.consensus.on('sync-accounts-tree', () => this.callbacks.syncStatus('sync-accounts-tree'));
			this.wrappedNode.consensus.on('verify-accounts-tree', () => this.callbacks.syncStatus('verify-accounts-tree'));
			this.wrappedNode.consensus.on('sync-finalize', () => this.callbacks.syncStatus('sync-finalize'));

			this.wrappedNode.network.on('peer-joined', (peer) => this.callbacks.peerJoined(peer));
			this.wrappedNode.network.on('peers-changed', () => this.callbacks.peersChanged());

			this.wrappedNode.blockchain.on('head-changed', () => this.callbacks.headChanged());

			if (finalOptions.connect) {
				this.wrappedNode.network.connect();
			}
		}, call, err);
	}

	get globalHashrate() {
		const nBits = this.wrappedNode.blockchain.head.header.nBits;
		const difficulty = Nimiq.BlockUtils.compactToDifficulty(nBits);
		return difficulty * Math.pow(2, 16) / Nimiq.Policy.BLOCK_TIME;
	}

	get currentSupply() {
		return this.getSupplyAt(this.wrappedNode.blockchain.height);
	}

	get blockReward() {
		return this.getBlockRewardAt(this.wrappedNode.blockchain.height);
	}

	get peerCount() {
		return this.wrappedNode.network.peerCount;
	}

	get blockHeight() {
		return this.wrappedNode.blockchain.height;
	}

	// get mempoolTxs() {
	// 	return this.wrappedNode.mempool._transactionSetByAddress.values().reduce((r, c) => {
	// 		r.push(...c.transactions);
	// 	}, []);
	// }
	//
	// get mempoolTxHashes() {
	// 	return this.mempoolTxs.map(it => Nimiq.BufferUtils.toHex(it._hash._obj));
	// }

	getBalance(obj, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			let addr = this.getAddress(obj);
			let account = null;
			if (this.wrappedNode.accounts) {
				account = await this.wrappedNode.accounts.get(addr);
			} else {
				account = await this.wrappedNode.consensus.getAccount(addr);
			}
			return account ? account.balance : 0;
		}, call, err);
	}

	watchForTransactions(where, obj, call = NimiqWrapper.LOG, err = NimiqWrapper.ERROR) {
		try {
			let watchAddr = this.getAddress(obj);
			if (this.nodeType == "NANO") {
				this.wrappedNode.consensus.addSubscriptions(watchAddr);
			}

			let trackID = this.wrappedNode.mempool.on("transaction-added", (tx) => {
				let lookingAt = [];

				if (where == "to") {
					lookingAt.push(tx.recipient);
				} else if (where == "from") {
					lookingAt.push(tx.sender);
				} else {
					lookingAt.push(tx.recipient);
					lookingAt.push(tx.sender);
				}

				if (lookingAt.some(addr => addr.equals(watchAddr))) {
					try {
						// Callback is called when the transaction arrives in the mempool.
						// It's up to the dev to track the transaction for confirmations and such.
						call(tx);
					} catch (ee) {
						// If an error is thrown when processing a transaction, the transaction is included alongside the error.
						err(ee, tx);
					}

					// let txHash = Nimiq.BufferUtils.toHex(tx._hash._obj);
					// let tracker = setInterval(() => {
					// 	if (!this.mempoolTxHashes.includes(txHash)) {
					// 		clearInterval(tracker);
					// 		callback(tx, "mined");
					// 	}
					// }, 1000);
				}
			});

			return {
				type : where,
				watching : watchAddr.toUserFriendlyAddress(),
				stopWatching : () => {
					this.wrappedNode.mempool.off("transaction-added", trackID);
				}
			}
		} catch (e) {
			err(e);
		}
	}

	sendTransaction(options = { }, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			let finalOptions = NimiqWrapper.collectOptions(options, [
				{
					names : [ "sender", "from", "fromWallet" ]
				}, {
					names : [ "recipient", "to", "address" ],
					mapOp : (v) => this.getAddress(v)
				}, {
					// Value is in number of luna.
					names : [ "value", "amount" ]
				}, {
					names : [ "fee", "txFee" ],
					value : 0
				}, {
					names : [ "fallbackFee", "fallback" ],
					value : 0
				}, {
					names : [ "extraData", "data", "message" ],
					mapOp : (v) => {
						if (typeof v == "string") {
							if (v.trim().length > 0) {
								return Nimiq.BufferUtils.fromAscii(v.trim());
							} else {
								return null;
							}
						}

						return v;
					},
					value : null
				}, {
					// For normal sendTransaction call, validity is block at which this transaction becomes valid.
					names : [ "validAt", "invalidUntil" ],
					value : this.blockHeight
				}
			]);

			if (finalOptions.fee) {
				if (finalOptions.fee > 0) {
					if (finalOptions.fee < 138) {
						throw NimiqWrapper.ERROR_MESSAGES.BAD_FEE;
					}
				} else {
					throw NimiqWrapper.ERROR_MESSAGES.BAD_FEE;
				}
			}

			return new Promise((resolve, reject) => {
				let tx = NimiqWrapper.createTransactionObject(finalOptions);

				// Idk if consensus.relayTransaction returns a returnCode the same way mempool.pushTransaction does.
				// So that's why the parameter has a default value;
				let finalCall = (returnCode = Nimiq.Mempool.ReturnCode.ACCEPTED) => {
					if (returnCode != Nimiq.Mempool.ReturnCode.ACCEPTED) {
						if (returnCode == Nimiq.Mempool.ReturnCode.FEE_TOO_LOW && finalOptions.fallbackFee) {
							let fallbackOptions = JSON.parse(JSON.stringify(finalOptions));
							fallbackOptions.fee = finalOptions.fallbackFee;

							let anotherTx = NimiqWrapper.createTransactionObject(fallbackOptions);
							let anotherCall = (anotherCode = Nimiq.Mempool.ReturnCode.ACCEPTED) => {
								if (anotherCode != Nimiq.Mempool.ReturnCode.ACCEPTED) {
									let errMess = Object.entries(Nimiq.Mempool.ReturnCode).filter(it => it[1] == anotherCode);
									reject(errMess.length > 0 ? errMess[0][0] : anotherCode, anotherTx);
								} else {
									this.wrappedNode.mempool.on("transaction-added", (receipt) => {
										if (receipt._hash.equals(anotherTx._hash)) {
											resolve(receipt);
										}
									});
								}
							};

							if (this.nodeType == "NANO") {
								this.wrappedNode.consensus.relayTransaction(anotherTx).then(anotherCall);
							} else {
								this.wrappedNode.mempool.pushTransaction(anotherTx).then(anotherCall);
							}
						} else {
							let errMess = Object.entries(Nimiq.Mempool.ReturnCode).filter(it => it[1] == returnCode);
							reject(errMess.length > 0 ? errMess[0][0] : anotherCode, tx);
						}
					} else {
						this.wrappedNode.mempool.on("transaction-added", (receipt) => {
							if (receipt._hash.equals(tx._hash)) {
								resolve(receipt);
							}
						});
					}
				};

				if (this.nodeType == "NANO") {
					this.wrappedNode.consensus.relayTransaction(tx).then(finalCall);
				} else {
					this.wrappedNode.mempool.pushTransaction(tx).then(finalCall);
				}
			});
		}, call, err);
	}

	getTransactionByHash(hash, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			if (this.nodeType != "FULL") {
				throw "Can only retrieve txs by hash on full node.";
			}

			let finalHash = null;
			if (hash instanceof Nimiq.Hash) {
				finalHash = hash;
			} else if (typeof hash == "string") {
				finalHash = Nimiq.Hash.fromHex(hash.replace("0x", ""));
			}

			if (finalHash == null) {
				throw NimiqWrapper.ERROR_MESSAGES.BAD_PARAM_TYPE;
			}

			let tx = await this.wrappedNode.blockchain.getTransactionInfoByHash(finalHash);
			let obj = {
				txHash : tx.transactionHash,
				blockHash : tx.blockHash,
				height : tx.blockHeight,
				index : tx.index,
				sender : tx.sender,
				recipient : tx.recipient
			};

			return obj;
		}, call, err);
	}

	getBlockByHash(hash, callback) {
		return NimiqWrapper.promisify(async () => {
			if (this.nodeType != "FULL") {
				throw "Can only retrieve blocks by hash on full node.";
			}

			let finalHash = null;
			if (hash instanceof Nimiq.Hash) {
				finalHash = hash;
			} else if (typeof hash == "string") {
				finalHash = Nimiq.Hash.fromHex(hash.replace("0x", ""));
			}

			if (finalHash == null) {
				throw NimiqWrapper.ERROR_MESSAGES.BAD_PARAM_TYPE;
			}

			let block = await this.wrappedNode.blockchain.getBlock(finalHash);
			let obj = {
				version : block.version,
				time : block.timestamp,
				height : block.height,
				nonce : block.nonce,
				hash : block.header._hash,
				lastHash : block.prevHash
			};

			return obj;
		}, call, err);
	}

	getBlockByHeight(height, callback) {
		return NimiqWrapper.promisify(async () => {
			if (this.nodeType != "FULL") {
				throw "Can only retrieve blocks by height on full node.";
			}

			let block = await this.wrappedNode.blockchain.getBlockAt(height);
			let obj = {
				version : block.version,
				time : block.timestamp,
				height : block.height,
				nonce : block.nonce,
				hash : block.header._hash,
				lastHash : block.prevHash
			};

			return obj;
		}, call, err);
	}

	initMiner(options = { }, call = NimiqWrapper.RETURN, err = NimiqWrapper.ERROR) {
		return NimiqWrapper.promisify(async () => {
			let finalOptions = NimiqWrapper.collectOptions(options, [
				{
					names : [ "pool", "soloMine" ],
					mapOp : (v, n) => {
						// If the name was soloMine return the opposite.
						return n == "soloMine" ? !v : v;
					},
					value : true
				}, {
					names : [ "address", "mineTo", "rewardAddress" ],
					mapOp : (v) => this.getAddress(v),
				}, {
					names : [ "extraData", "minerNonce" ],
					mapOp : (v) => {
						if (typeof v == "string") {
							return Nimiq.BufferUtils.fromAscii(v);
						} else if (v instanceof Uint8Array) {
							return v;
						} else {
							throw NimiqWrapper.ERROR_MESSAGES.BAD_DATA;
						}
					},
					value : new Uint8Array(0)
				}, {
					names : [ "host", "poolHost" ],
					value : "us.nimpool.io"
				}, {
					names : [ "port", "poolPort" ],
					value : "8444"
				}, {
					// Purposely using mine as an alias same as an alias for the start function's options.
					names : [ "startMining", "mine" ],
					value : false
				}
			]);

			if (finalOptions.pool) {
				if (this.nodeType == "NANO") {
					this.wrappedMiner = new Nimiq.NanoPoolMiner(this.wrappedNode.blockchain, this.wrappedNode.network.time, finalOptions.address, Nimiq.BasePoolMiner.generateDeviceId(this.wrappedNode.network.config), finalOptions.extraData);
				} else {
					this.wrappedMiner = new Nimiq.SmartPoolMiner(this.wrappedNode.blockchain, this.wrappedNode.accounts, this.wrappedNode.mempool, this.wrappedNode.network.time, finalOptions.address, Nimiq.BasePoolMiner.generateDeviceId(this.wrappedNode.network.config), finalOptions.extraData);
				}
			} else {
				this.wrappedMiner = new Nimiq.Miner(this.wrappedNode.blockchain, this.wrappedNode.accounts, this.wrappedNode.mempool, this.wrappedNode.network.time, finalOptions.address, finalOptions.extraData);

			}

			this.wrappedNode.miner = this.wrappedMiner;
			this.wrappedMiner.on('start', () => this.callbacks.minerState('started'));
			this.wrappedMiner.on('stop', () => this.callbacks.minerState('stopped'));

			if (finalOptions.pool) {
				this.wrappedMiner.on('connection-state', state => {
					if (state == Nimiq.BasePoolMiner.ConnectionState.CONNECTED) {
						this.callbacks.poolConnection("connected");

						if (finalOptions.startMining) {
							this.startMining();
						}
					} else if (state == Nimiq.BasePoolMiner.ConnectionState.CONNECTING) {
						this.callbacks.poolConnection("connecting");
					} else if (state == Nimiq.BasePoolMiner.ConnectionState.CLOSED) {
						this.callbacks.poolConnection("disconnected");
					} else {
						NimiqWrapper.ERROR(NimiqWrapper.ERROR_MESSAGES.UNKNOWN_STATE);
					}
				});

				this.wrappedMiner.connect(finalOptions.host, finalOptions.port);
			} else {
				if (finalOptions.startMining) {
					this.startMining();
				}
			}
		}, call, err);
	}

	get isMining() {
		return this.wrappedMiner.working;
	}

	get hashrate() {
		return this.wrappedMiner.hashrate;
	}

	get poolBalance() {
		return this.wrappedMiner.balance;
	}

	get payoutBalance() {
		return this.wrappedMiner.confirmedBalance;
	}

	get maxThreads() {
		if (IS_BROWSER) {
			return window.navigator.hardwareConcurrency;
		} else {
			return require('os').cpus().length;
		}
	}

	get minerThreads() {
		return this.wrappedMiner.threads;
	}

	set minerThreads(t) {
		this.wrappedMiner.threads = t;
	}

	startMining() {
		if (!this.wrappedMiner) {
			throw NimiqWrapper.ERROR_MESSAGES.NO_MINER_YET;
		}

		if (this.nodeType == "NANO") {
			throw "Can't mine on nano nodes";
		}

		this.wrappedMiner.startWork();
	}

	stopMining() {
		if (!this.wrappedMiner) {
			throw NimiqWrapper.ERROR_MESSAGES.NO_MINER_YET;
		}

		if (this.nodeType == "NANO") {
			throw "Can't mine on nano nodes";
		}

		this.wrappedMiner.stopWork();
	}

	estimateRewardPerHour() {
		if (!this.wrappedMiner) {
			throw NimiqWrapper.ERROR_MESSAGES.NO_MINER_YET;
		}

		let myHash   = this.wrappedMiner.hashrate;
		let globalHR = this.globalHashrate;
		let reward   = Nimiq.Policy.lunasToCoins(Nimiq.Policy.blockRewardAt(this.blockHeight));
		let perBlock = (myHash / globalHR) * reward;

		return perBlock * (60 / 1); //1 block per minute, 60 minutes in an hour.
	}
}

if (!IS_BROWSER) {
	module.exports = NimiqWrapper;
}
