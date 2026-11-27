-- Site appearance (backgrounds for the whole app, top bar and footer) and footer content.
-- Both live in app_settings; these rows seed the defaults, including Chess Arena's social links.
-- An existing row is never overwritten.
INSERT INTO app_settings(key, value) VALUES ('appearance', '{
  "page": {"background": "", "darkBackground": "", "backgroundImage": "", "veil": 55, "fixed": true},
  "nav": {"background": "", "darkBackground": "", "color": ""},
  "footer": {"background": "", "darkBackground": "", "backgroundImage": "", "veil": 40, "color": ""}
}'::jsonb) ON CONFLICT (key) DO NOTHING;

INSERT INTO app_settings(key, value) VALUES ('footer', '{
  "about": "Interactive chess courses: read the idea, then play the move yourself. Every lesson answers your moves the way a good coach would.",
  "phone": "0770601798",
  "email": "",
  "address": "",
  "socials": {
    "facebook": "https://www.facebook.com/profile.php?id=61596560513247",
    "instagram": "https://www.instagram.com/chessarenajo/",
    "youtube": "", "tiktok": "", "x": "", "whatsapp": ""
  },
  "columns": [
    {"title": "Learn", "links": ["store", "start", "library", "review"]},
    {"title": "Help", "links": ["help", "report"]}
  ],
  "copyright": ""
}'::jsonb) ON CONFLICT (key) DO NOTHING;
