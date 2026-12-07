const codes = [
    'INVALID_REQUEST',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'SAVE_CONFLICT',
    'IDEMPOTENCY_CONFLICT',
    'ACTION_REJECTED',
    'SCORE_REJECTED',
    'RATE_LIMITED',
    'UNAVAILABLE',
    'UNKNOWN',
]
export const GamesErrorCode = Object.freeze(
    Object.fromEntries(codes.map((code) => [code, code]))
)

export class GamesServiceException extends Error {
    constructor(code, retryAfterSeconds = null, cause) {
        super(code, { cause })
        this.name = 'GamesServiceException'
        this.code = code
        this.retryAfterSeconds = retryAfterSeconds
    }
}

export class LumaGames {
    #backend
    constructor(backend) {
        this.#backend = backend
    }
    forGame(gameId) {
        if (!gameId?.trim()) throw new TypeError('A game ID is required')
        return this.#backend.forGame(gameId)
    }
}
