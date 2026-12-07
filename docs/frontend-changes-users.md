# API changes: user management

For the frontend developer. Not committed or deployed yet. Field-level details are in `docs/api-contract.md`.

| Endpoint | Who | What it does |
|---|---|---|
| `GET auth/user/get_all/` | Any signed-in user | Active people with `userId`, `name`, `role`, sorted by name. Use it for owner and assignee pickers. `search_key` (name), `role`, paging |
| the same | ADMIN | Adds `email`, `isActive`, `lastLogin`, dates and inactive accounts. Pending registrations: `filter_key=isActive&filter_value=false` |
| `PUT auth/user/update/` | ADMIN; anyone for their own name | Body: `target_user_id` and any of `name`, `role`, `is_active`. The answer adds `ownedCompanies` and `openFollowUps` (reassign these after deactivating someone) |
| `PUT auth/user/reset_password/` | ADMIN | Body: `target_user_id`, `new_password`. Signs that person out everywhere. Tell them to change it afterwards; nothing forces it |

Rules:
- Nobody can change their own role or deactivate themselves (409). Use `auth/user/update_password/` for your own password.
- A role change or deactivation ends the person's refresh tokens. A deactivated person is refused at once. After a role change their current access token still works until it expires, with the new role applied immediately.
- The parameter is `target_user_id`, not `user_id`.
- The email address cannot be changed.

Also new: `createdByName` on contacts and `requestedByName` on research runs. Neither can be sorted or filtered.
