import { z } from "zod";
declare const ServerConfigSchema: z.ZodObject<{
    port: z.ZodDefault<z.ZodNumber>;
    apiBaseUrl: z.ZodString;
    allowedOrigins: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    enableDnsRebindingProtection: z.ZodDefault<z.ZodBoolean>;
    allowedHosts: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
}, "strip", z.ZodTypeAny, {
    port: number;
    apiBaseUrl: string;
    allowedOrigins: string[];
    enableDnsRebindingProtection: boolean;
    allowedHosts: string[];
}, {
    apiBaseUrl: string;
    port?: number | undefined;
    allowedOrigins?: string[] | undefined;
    enableDnsRebindingProtection?: boolean | undefined;
    allowedHosts?: string[] | undefined;
}>;
type ServerConfig = z.infer<typeof ServerConfigSchema>;
declare class BlogWriterMCPServer {
    private server;
    private config;
    private transports;
    constructor(config: ServerConfig);
    private setupTools;
    private validateApiKey;
    private makeApiRequest;
    startServer(): Promise<void>;
}
export { BlogWriterMCPServer, ServerConfigSchema };
export type { ServerConfig };
//# sourceMappingURL=index.d.ts.map