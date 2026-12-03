# Authentication

Customer registration creates the customer role only. Seed the owner once through `OWNER_EMAIL` and `OWNER_PASSWORD`. The seed refuses to elevate an existing non-owner account and preserves an existing owner password. Owner and staff sign in through the separate console. Staff invitation creates a random inaccessible password and sends a password-set link through the worker.

Passwords use bcrypt. Separate keys sign 15-minute access and 14-day refresh JWTs. Refresh replaces the stored token hash atomically. Access checks the live session and current server-side permission assignments. Logout, blocking, role changes and password reset can revoke sessions. Cookie attributes include HttpOnly, SameSite Lax and Secure in production. Use TLS end to end.

Email verification and reset store expiring token hashes. The links keep tokens in URL fragments. Configure the mail worker and sender for production and test delivery before enabling customer checkout.
