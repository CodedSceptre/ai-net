/**
 * GET /api/agents/search — full-text agent search with cursor pagination.
 *
 * Uses the FTS5 virtual table (migration 007) to match natural-language
 * queries against agent ids and capability slugs. Results are ranked by
 * relevance (BM25) then reputation score descending. Limit is capped at 50.
 *
 * @openapi
 * /api/agents/search:
 *   get:
 *     summary: Full-text search for agents by capability or name
 *     description: >
 *       Performs a full-text search over agent id and capability slugs using
 *       SQLite FTS5. Results are ranked by relevance then reputation score.
 *       Uses cursor-based pagination; maximum 50 results per page.
 *     operationId: searchAgents
 *     tags: [Agents]
 *     security: []
 *     parameters:
 *       - in: query
 *         name: q
 *         required: true
 *         schema: { type: string, minLength: 1, maxLength: 200 }
 *         description: Free-text search query
 *         example: "code review"
 *       - in: query
 *         name: cursor
 *         schema: { type: string }
 *         description: Opaque pagination cursor from a previous response
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 50, default: 20 }
 *         description: Number of results per page (max 50)
 *     responses:
 *       200:
 *         description: Paginated search results
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: object
 *                   properties:
 *                     items:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/Agent'
 *                     pagination:
 *                       type: object
 *                       properties:
 *                         limit: { type: integer }
 *                         nextCursor: { type: string, nullable: true }
 *                         hasNextPage: { type: boolean }
 *       400:
 *         description: Validation error (missing or invalid query)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       500:
 *         description: Internal server error
 */
import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { createAgentDb, getAgentDb, type AgentDb } from "../../db/agents";

const AgentSearchQuerySchema = z.object({
  q: z.string().min(1, "Search query is required").max(200, "Query must be 200 characters or fewer"),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export interface AgentSearchRouterOptions {
  db?: AgentDb;
}

export function createAgentSearchRouter(options: AgentSearchRouterOptions = {}): Router {
  const router = Router();
  const getDb = () => options.db ?? createAgentDb(getAgentDb());

  router.get("/", (req: Request, res: Response, next: NextFunction): void => {
    const parse = AgentSearchQuerySchema.safeParse(req.query);
    if (!parse.success) {
      res.status(400).json({ error: parse.error.flatten() });
      return;
    }

    const { q, cursor, limit } = parse.data;

    try {
      const db = getDb();
      const page = db.searchFts({ q, cursor, limit });

      res.json({
        data: {
          items: page.items,
          pagination: {
            limit,
            nextCursor: page.nextCursor ?? null,
            hasNextPage: !!page.nextCursor,
          },
        },
        _links: {
          self: `/api/agents/search?q=${encodeURIComponent(q)}&limit=${limit}`,
          ...(page.nextCursor
            ? {
                next: `/api/agents/search?q=${encodeURIComponent(q)}&cursor=${encodeURIComponent(page.nextCursor)}&limit=${limit}`,
              }
            : {}),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
