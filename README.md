# Secret Santa – Groups

A simple gift-exchange web app. Anyone can create a group, share the invite code,
and everyone in the group gets a secret match after the organizer runs the draw.

## Run it

```bash
pip install -r requirements.txt
python app.py
```

Open http://127.0.0.1:5000

## How it works

1. **Create an account** (name, username, password).
2. **Create a group** – you become its organizer. Share the 6-character invite code.
3. **Others join** with the code from the *Join with a code* box.
4. Everyone adds a **gift hint**. The organizer sets the budget and an optional note.
5. The organizer clicks **Draw names** (minimum 3 members).
6. Each member taps **Reveal my match** to see who they are gifting.

## Rules

- One big circle draw: everyone gives exactly one gift and receives exactly one, nobody gets themselves.
- Joining is closed after a draw; the organizer can **Reset draw** to let new people in.
- Removing a member or someone leaving resets the draw so the circle stays valid.
- Only the organizer can draw, reset, edit settings, remove members or delete the group.

## Organizer control center

Every group's organizer gets:

- **Stats** – total joined, logged in, draw status
- **Draw controls** – draw / redraw / reset, and *Include me in the draw* (so the organizer can moderate without playing)
- **Group details** – name, gift budget and an event note shown to all members
- **Who got whose name** – all pairings with the receiver's gift hint, with a Hide/Show names toggle
- **Members & login activity** – login status, login count, last login, joined time, match status, and Remove

## Configuration

| Variable | Purpose | Default |
|---|---|---|
| `SECRET_KEY` | Session signing key | random key saved in `.secret_key` |
| `HOST` / `PORT` | Bind address / port | `127.0.0.1` / `5000` |
| `FLASK_DEBUG` | Set to `1` for debug mode (local only) | off |

Data is stored in `secretsanta.db` (SQLite). Delete the file to start fresh.
For production use a real WSGI server (e.g. `gunicorn app:app`) behind HTTPS.

## Roles

| Role | What they can do |
|---|---|
| **Member** | Join groups by code, edit their gift hint, reveal their own match |
| **Group organizer** (whoever creates a group) | See who is in the group; draw / redraw / reset; edit budget and note; remove members; delete the group. Cannot see pairings or login activity |
| **Admin** (`jahnavi`) | Sees every group's pairings (with Hide/Show), all registered users with login activity, can redraw/reset/delete any group and remove users |

The admin account is created automatically on first run with the default password `jahnavi789@`.
**Change it before sharing the app**: set `ADMIN_USERNAME` and `ADMIN_PASSWORD` environment variables
(for example `ADMIN_PASSWORD="a-strong-password" python app.py`).

## Gift shopping links

Each group page has a **Shop for the gift** section with search links to Blinkit, Zepto,
Swiggy Instamart, Amazon, Flipkart, Myntra, IGP and FNP. After you reveal your match, the search
box is pre-filled with their gift hint. Edit it and the links update. To add or remove a store,
edit the `SHOPS` list near the top of the shopping section in `static/app.js`.

## Phone numbers

Phone numbers are optional. Add one when creating an account, or later under **My account** on the
groups page. You can then log in with either your username or your phone number. Ten-digit Indian
mobile numbers are saved as `+91…`; other countries need a leading `+` (e.g. `+44 7700 900123`).
Only the user and the admin can see a phone number. Group organizers and members cannot.
