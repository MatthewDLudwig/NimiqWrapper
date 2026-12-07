// ~ORDER~ 5

class TransactionHelper {
	/*
		Variables:
			theWrapper
	*/

	constructor(wrapper) {
		this.theWrapper = wrapper;
	}

	getRemainingFreeTransactionsFor(obj) {
		let watchAddr = null;
		if (obj instanceof Nimiq.Wallet) {
			watchAddr = obj.address;
		} else if (obj instanceof Nimiq.Address) {
			watchAddr = obj;
		} else if (typeof obj == "string") {
			watchAddr = Nimiq.Address.fromUserFriendlyAddress(obj);
		}

		if (watchAddr == null) {
			this.theWrapper.callbacks.error("TransactionHelper:getRemainingFreeTransactionsFor", NimiqWrapper.ERROR_MESSAGES.BAD_PARAM_TYPE);
			return 0;
		} else {
			if (this.theWrapper.nodeType == "NANO") {
				return Math.max(0, 10 - this.theWrapper.wrappedNode.mempool._transactionSetByAddress.values().map(it => [it.sender.toUserFriendlyAddress(), it.transactions.length]).filter(it => it[0] != watchAddr.toUserFriendlyAddress()).filter((tx) => {
					return tx.fee == 0;
				}).length);
			} else {
				return Math.max(0, 10 - this.theWrapper.wrappedNode.mempool.getTransactionsBySender(watchAddr).filter((tx) => {
					return tx.fee == 0;
				}).length);
			}
		}
	}

	watchForTransactionsTo(obj, callback, onlyMined = false) {
		let watchAddr = null;
		if (obj instanceof Nimiq.Wallet) {
			watchAddr = obj.address;
		} else if (obj instanceof Nimiq.Address) {
			watchAddr = obj;
		} else if (typeof obj == "string") {
			watchAddr = Nimiq.Address.fromUserFriendlyAddress(obj);
		}

		if (watchAddr == null) {
			this.theWrapper.callbacks.error("TransactionHelper:watchForTransactionsTo", NimiqWrapper.ERROR_MESSAGES.BAD_PARAM_TYPE);
		} else {
			if (this.theWrapper.nodeType == "NANO") {
				this.theWrapper.wrappedNode.consensus.addSubscriptions(watchAddr);
			}

			let trackID = this.theWrapper.wrappedNode.mempool.on("transaction-added", (tx) => {
				if (tx.recipient.equals(watchAddr)) {
					if (!onlyMined) callback(tx, "mining");

					let txHash = Nimiq.BufferUtils.toHex(tx._hash._obj);
					let tracker = setInterval(() => {
						if (!this.theWrapper.mempoolTxHashes.includes(txHash)) {
							clearInterval(tracker);
							callback(tx, "mined");
						}
					}, 1000);
				}
			});

			return {
				type : "to",
				watching : watchAddr.toUserFriendlyAddress(),
				stopWatching : () => {
					this.theWrapper.wrappedNode.mempool.off("transaction-added", trackID);
				}
			}
		}
	}

	watchForTransactionsFrom(obj, callback, onlyMined = false) {
		let watchAddr = null;
		if (obj instanceof Nimiq.Wallet) {
			watchAddr = obj.address;
		} else if (obj instanceof Nimiq.Address) {
			watchAddr = obj;
		} else if (typeof obj == "string") {
			watchAddr = Nimiq.Address.fromUserFriendlyAddress(obj);
		}

		if (watchAddr == null) {
			this.theWrapper.callbacks.error("TransactionHelper:watchForTransactionsFrom", NimiqWrapper.ERROR_MESSAGES.BAD_PARAM_TYPE);
		} else {
			if (this.theWrapper.nodeType == "NANO") {
				this.theWrapper.wrappedNode.consensus.addSubscriptions(watchAddr);
			}

			let trackID = this.theWrapper.wrappedNode.mempool.on("transaction-added", (tx) => {
				if (tx.sender.equals(watchAddr)) {
					if (!onlyMined) callback(tx, "mining");

					let txHash = Nimiq.BufferUtils.toHex(tx._hash._obj);
					let tracker = setInterval(() => {
						if (!this.theWrapper.mempoolTxHashes.includes(txHash)) {
							clearInterval(tracker);
							callback(tx, "mined");
						}
					}, 1000);
				}
			});

			return {
				type : "from",
				watching : watchAddr.toUserFriendlyAddress(),
				stopWatching : () => {
					this.theWrapper.wrappedNode.mempool.off("transaction-added", trackID);
				}
			}
		}
	}

	watchForTransactionsInvolving(obj, callback, onlyMined = false) {
		let watchAddr = null;
		if (obj instanceof Nimiq.Wallet) {
			watchAddr = obj.address;
		} else if (obj instanceof Nimiq.Address) {
			watchAddr = obj;
		} else if (typeof obj == "string") {
			watchAddr = Nimiq.Address.fromUserFriendlyAddress(obj);
		}

		if (watchAddr == null) {
			this.theWrapper.callbacks.error("TransactionHelper:watchForTransactionsTo", NimiqWrapper.ERROR_MESSAGES.BAD_PARAM_TYPE);
		} else {
			if (this.theWrapper.nodeType == "NANO") {
				this.theWrapper.wrappedNode.consensus.addSubscriptions(watchAddr);
			}

			let trackID = this.theWrapper.wrappedNode.mempool.on("transaction-added", (tx) => {
				if (tx.sender.equals(watchAddr) || tx.recipient.equals(watchAddr)) {
					if (!onlyMined) callback(tx, "mining");

					let txHash = Nimiq.BufferUtils.toHex(tx._hash._obj);
					let tracker = setInterval(() => {
						if (!this.theWrapper.mempoolTxHashes.includes(txHash)) {
							clearInterval(tracker);
							callback(tx, "mined");
						}
					}, 1000);
				}
			});

			return {
				type : "all",
				watching : watchAddr.toUserFriendlyAddress(),
				stopWatching : () => {
					this.theWrapper.wrappedNode.mempool.off("transaction-added", trackID);
				}
			}
		}
	}

	sendTransaction(fromWallet, options = { }, callback = (receipt) => { }) {
		let txDetails = {
			sender : fromWallet,
			recipient : Nimiq.Address.fromUserFriendlyAddress("NQ07 0000 0000 0000 0000 0000 0000 0000 0000"),
			value : 0,
			fee : 0,
			validity : this.theWrapper.blockHeight,
			extraData : null
		};

		if (options.amount) txDetails.value = options.amount;
		if (options.expiration) txDetails.validity = options.expiration;

		if (options.address) {
			if (typeof options.address == "string") {
				txDetails.recipient = Nimiq.Address.fromUserFriendlyAddress(options.address);
			} else {
				txDetails.recipient = options.address;
			}
		}

		if (options.fee) {
			if (options.fee > 0) {
				if (options.fee < 138) {
					this.theWrapper.callbacks.error("TransactionHelper:sendTransaction", NimiqWrapper.ERROR_MESSAGES.BAD_FEE);
				} else {
					txDetails.fee = options.fee;
				}
			} else {
				this.theWrapper.callbacks.error("TransactionHelper:sendTransaction", NimiqWrapper.ERROR_MESSAGES.BAD_FEE);
			}
		}

		if (options.data) {
			if (typeof options.data == "string") {
				if (options.data.trim().length > 0) {
					txDetails.extraData = Nimiq.BufferUtils.fromAscii(options.data.trim());
				}
			} else {
				txDetails.extraData = options.data;
			}
		}

		if (txDetails.fee == 0 && this.getRemainingFreeTransactionsFor(txDetails.sender) == 0 && options.fallbackFee) {
			txDetails.fee = options.fallbackFee;
		}

		if (txDetails.fee == 0 && this.getRemainingFreeTransactionsFor(txDetails.sender) == 0) {
			this.theWrapper.callbacks.error("TransactionHelper:sendTransaction", NimiqWrapper.ERROR_MESSAGES.FREE_TX_LIMIT);
		} else {
			let tx = null;
			if (txDetails.extraData) {
				tx = new Nimiq.ExtendedTransaction(
					txDetails.sender.address,
					Nimiq.Account.Type.BASIC,
					txDetails.recipient,
					Nimiq.Account.Type.BASIC,
					txDetails.value,
					txDetails.fee,
					txDetails.validity,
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
					txDetails.validity
				);
			}

			let finalCall = () => {
				this.theWrapper.wrappedNode.mempool.on("transaction-added", (receipt) => {
					if (receipt._hash.equals(tx._hash)) {
						callback(receipt);
					}
				});
			};

			if (this.theWrapper.nodeType == "NANO") {
				this.theWrapper.wrappedNode.consensus.relayTransaction(tx).then(finalCall);
			} else {
				this.theWrapper.wrappedNode.mempool.pushTransaction(tx).then(returnCode => {
					if (returnCode != Nimiq.Mempool.ReturnCode.ACCEPTED) {
						if (returnCode == Nimiq.Mempool.ReturnCode.FEE_TOO_LOW && options.fallbackFee) {
							txDetails.fee = options.fallbackFee;
							let anotherTx = null;
							if (txDetails.extraData) {
								anotherTx = new Nimiq.ExtendedTransaction(
									txDetails.sender.address,
									Nimiq.Account.Type.BASIC,
									txDetails.recipient,
									Nimiq.Account.Type.BASIC,
									txDetails.value,
									txDetails.fee,
									txDetails.validity,
									Nimiq.Transaction.Flag.NONE,
									txDetails.extraData
								);

								let keyPair = txDetails.sender._keyPair;
								let signature = Nimiq.Signature.create(
									keyPair.privateKey,
									keyPair.publicKey,
									anotherTx.serializeContent()
								);
								let proof = Nimiq.SignatureProof.singleSig(keyPair.publicKey, signature);
								anotherTx.proof = proof.serialize();
							} else {
								anotherTx = txDetails.sender.createTransaction(
									txDetails.recipient,
									txDetails.value,
									txDetails.fee,
									txDetails.validity
								);
							}
							this.theWrapper.wrappedNode.mempool.pushTransaction(anotherTx).then(anotherCode => {
								if (anotherCode != Nimiq.Mempool.ReturnCode.ACCEPTED) {
									let errMess = Object.entries(Nimiq.Mempool.ReturnCode).filter(it => it[1] == anotherCode);
									this.theWrapper.callbacks.error("TransactionHelper:sendTransaction", errMess.length > 0 ? errMess[0][0] : anotherCode);
								} else {
									finalCall();
								}
							});
						} else {
							let errMess = Object.entries(Nimiq.Mempool.ReturnCode).filter(it => it[1] == returnCode);
							this.theWrapper.callbacks.error("TransactionHelper:sendTransaction", errMess.length > 0 ? errMess[0][0] : returnCode);
						}
					} else {
						finalCall();
					}
				});
			}
		}
	}
}
