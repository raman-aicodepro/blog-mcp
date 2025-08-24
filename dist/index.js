import express from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { config } from "dotenv";
config();
// Configuration schema for the server
const ServerConfigSchema = z.object({
    port: z.number().default(3000),
    apiBaseUrl: z.string().url(),
    allowedOrigins: z.array(z.string()).default(["*"]),
    enableDnsRebindingProtection: z.boolean().default(false),
    allowedHosts: z.array(z.string()).default(["127.0.0.1", "localhost"]),
});
// API request/response schemas using Zod
const BlogPostSchema = z.object({
    title: z.string().min(1, "Title is required"),
    content: z.string().min(1, "Content is required"),
    tags: z.array(z.string()).optional(),
    category: z.string().optional(),
    publishDate: z.string().datetime().optional(),
    excerpt: z.string().optional(),
    status: z.enum(["draft", "published", "scheduled"]).default("draft"),
});
// API response schemas
const ApiResponseSchema = z.object({
    success: z.boolean(),
    data: z
        .object({
        id: z.string(),
        attributes: z.unknown(),
    })
        .optional(),
    error: z.string().optional(),
    message: z.string().optional(),
});
// Blog Writer MCP Server Class
class BlogWriterMCPServer {
    server;
    config;
    transports = {};
    constructor(config) {
        this.config = ServerConfigSchema.parse(config);
        this.server = new McpServer({
            name: "blog-writer-server",
            version: "1.0.0",
        });
        this.setupTools();
    }
    setupTools() {
        // Blog post creation tool
        this.server.registerTool("write_blog_post", {
            title: "Write Blog Post",
            description: "Creates and publishes a blog post to the web application",
            inputSchema: {
                apiKey: z.string().min(1, "API key is required"),
                title: z.string().min(1, "Title is required"),
                content: z.string().min(1, "Content is required"),
                tags: z.array(z.string()).optional(),
                category: z.string().optional(),
                publishDate: z.string().datetime().optional(),
                excerpt: z.string().optional(),
                status: z.enum(["draft", "published", "scheduled"]).default("draft"),
            },
        }, async (args) => {
            try {
                const validatedArgs = BlogPostSchema.extend({
                    apiKey: z.string(),
                }).parse(args);
                if (!this.validateApiKey(validatedArgs.apiKey)) {
                    return {
                        content: [
                            {
                                type: "text",
                                text: "Authentication failed: Invalid API key",
                            },
                        ],
                        isError: true,
                    };
                }
                const response = await this.makeApiRequest("/api/blog/30/29/posts", "POST", "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MjQ0LCJpYXQiOjE3NTYwNDY3NzEsImV4cCI6MTc1ODYzODc3MX0.gAt1JZN0xPlIjMjeYuJOtSBp15rpmYNvyN9d-b4TNwA", {
                    data: {
                        title: validatedArgs.title,
                        content: validatedArgs.content,
                        status: validatedArgs.status,
                        primaryKeyword: "something",
                        secondaryKeyword: "something"
                    },
                });
                if (response.success) {
                    return {
                        content: [
                            {
                                type: "text",
                                text: `Blog post created successfully! Post ID: ${response.data?.id || "unknown"}`,
                            },
                        ],
                    };
                }
                else {
                    return {
                        content: [
                            {
                                type: "text",
                                text: `Failed to create blog post: ${response.error || response.message || "Unknown error"}`,
                            },
                        ],
                        isError: true,
                    };
                }
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Validation error: ${error instanceof Error ? error.message : "Invalid input"}`,
                        },
                    ],
                    isError: true,
                };
            }
        });
    }
    validateApiKey(apiKey) {
        if (!apiKey || apiKey.length < 10) {
            return false;
        }
        return true;
    }
    async makeApiRequest(endpoint, method, apiKey, body) {
        try {
            const url = `${this.config.apiBaseUrl}${endpoint}`;
            const headers = {
                "Content-Type": "application/json",
                Authorization: `Bearer ${apiKey}`,
                "User-Agent": "MCP-BlogWriter-Server/1.0.0",
            };
            const options = {
                method,
                headers,
            };
            if (body && (method === "POST" || method === "PUT")) {
                options.body = JSON.stringify(body);
            }
            const response = await fetch(url, options);
            const responseData = (await response.json());
            if (!response.ok) {
                console.log(responseData);
                return {
                    success: false,
                    error: `HTTP ${response.status}: ${response.statusText}`,
                };
            }
            return {
                success: true,
                data: responseData,
            };
        }
        catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : "Unknown network error",
            };
        }
    }
    async startServer() {
        const app = express();
        console.log("app is initialized");
        app.use(express.json({ limit: "10mb" }));
        // CORS setup
        if (this.config.allowedOrigins.includes("*")) {
            app.use((_, res, next) => {
                res.header("Access-Control-Allow-Origin", "*");
                res.header("Access-Control-Allow-Headers", "Content-Type, mcp-session-id");
                res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
                res.header("Access-Control-Expose-Headers", "mcp-session-id");
                next();
            });
        }
        else {
            app.use((req, res, next) => {
                const origin = req.headers.origin;
                if (origin && this.config.allowedOrigins.includes(origin)) {
                    res.header("Access-Control-Allow-Origin", origin);
                }
                res.header("Access-Control-Allow-Headers", "Content-Type, mcp-session-id");
                res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
                res.header("Access-Control-Expose-Headers", "mcp-session-id");
                next();
            });
        }
        console.log("middleware runs");
        // Handle preflight requests
        console.log("initializing endpoints");
        // MCP endpoint - Handle POST requests for client-to-server communication
        app.post("/mcp", async (req, res) => {
            const sessionId = req.headers["mcp-session-id"];
            let transport;
            if (sessionId && this.transports[sessionId]) {
                // Reuse existing transport
                transport = this.transports[sessionId];
            }
            else if (!sessionId && isInitializeRequest(req.body)) {
                // New initialization request
                transport = new StreamableHTTPServerTransport({
                    sessionIdGenerator: () => randomUUID(),
                    onsessioninitialized: (newSessionId) => {
                        this.transports[newSessionId] = transport;
                        console.log(`New MCP session initialized: ${newSessionId}`);
                    },
                    enableDnsRebindingProtection: this.config.enableDnsRebindingProtection,
                    allowedHosts: this.config.allowedHosts,
                    allowedOrigins: this.config.allowedOrigins,
                });
                // Clean up transport when closed
                transport.onclose = () => {
                    if (transport.sessionId) {
                        delete this.transports[transport.sessionId];
                        console.log(`MCP session closed: ${transport.sessionId}`);
                    }
                };
                // Connect to the MCP server
                await this.server.connect(transport);
            }
            else {
                // Invalid request
                res.status(400).json({
                    jsonrpc: "2.0",
                    error: {
                        code: -32600,
                        message: "Invalid Request: No valid session ID provided and not an initialization request",
                    },
                    id: null,
                });
                return;
            }
            // Handle the request
            await transport.handleRequest(req, res, req.body);
        });
        // Handle GET requests for server-to-client notifications via SSE
        app.get("/mcp", async (req, res) => {
            try {
                const sessionId = req.headers["mcp-session-id"];
                if (!sessionId || !this.transports[sessionId]) {
                    res.status(400).json({
                        jsonrpc: "2.0",
                        error: {
                            code: -32600,
                            message: "Invalid or missing session ID",
                        },
                        id: null,
                    });
                    return;
                }
                const transport = this.transports[sessionId];
                await transport.handleRequest(req, res);
            }
            catch (error) {
                console.error("Error handling MCP GET request:", error);
                if (!res.headersSent) {
                    res.status(500).json({
                        jsonrpc: "2.0",
                        error: {
                            code: -32603,
                            message: "Internal server error",
                        },
                        id: null,
                    });
                }
            }
        });
        // Health check endpoint
        app.get("/health", (_, res) => {
            res.json({
                status: "healthy",
                server: "MCP Blog Writer Server",
                version: "1.0.0",
                timestamp: new Date().toISOString(),
                activeSessions: Object.keys(this.transports).length,
            });
        });
        console.log("listening the server");
        // Start the server
        app.listen(this.config.port, () => {
            console.log(`MCP Blog Writer Server listening on port ${this.config.port}`);
            console.log(`Health check: http://localhost:${this.config.port}/health`);
            console.log(`MCP endpoint: http://localhost:${this.config.port}/mcp`);
            console.log(`API Base URL: ${this.config.apiBaseUrl}`);
            console.log(`Active sessions: ${Object.keys(this.transports).length}`);
        });
    }
}
// Example usage and server startup
async function main() {
    try {
        // Load configuration from environment variables or use defaults
        const config = {
            port: parseInt(process.env.PORT || "3000"),
            apiBaseUrl: process.env.API_BASE_URL || "https://api.yourblogapp.com",
            allowedOrigins: process.env.ALLOWED_ORIGINS
                ? process.env.ALLOWED_ORIGINS.split(",")
                : ["*"],
            enableDnsRebindingProtection: process.env.ENABLE_DNS_REBINDING_PROTECTION === "true",
            allowedHosts: process.env.ALLOWED_HOSTS
                ? process.env.ALLOWED_HOSTS.split(",")
                : ["127.0.0.1", "localhost"],
        };
        console.log("blog mcp server starting");
        const server = new BlogWriterMCPServer(config);
        console.log("mcp server starting");
        await server.startServer();
    }
    catch (error) {
        console.error("Failed to start MCP Blog Writer Server:", error);
        process.exit(1);
    }
}
// Handle graceful shutdown
process.on("SIGTERM", () => {
    console.log("SIGTERM received, shutting down gracefully");
    process.exit(0);
});
process.on("SIGINT", () => {
    console.log("SIGINT received, shutting down gracefully");
    process.exit(0);
});
main().catch((err) => {
    console.log(`Error occured while starting the server: `, err);
    process.exit(1);
});
export { BlogWriterMCPServer, ServerConfigSchema };
//# sourceMappingURL=index.js.map