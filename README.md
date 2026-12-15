# zheatmap

Drop a Strava export ZIP or select the extracted folder containing `activities.csv` and `activities/`. The app reads GPX and FIT files, including gzip-compressed versions. Without the CSV, activity types appear as Unclassified.

The browser processes the export locally. Reloading clears the map; select your export again to reload your tracks. OpenStreetMap receives tile requests for the areas you view. No activity files are included in the site build.

## Publish on GitHub Pages

1. Push the code in this repository to the `main` branch of a GitHub repository. Keep your Strava export outside the repository.
2. In **Settings → Pages → Build and deployment**, select **GitHub Actions** as the source.
3. In **Actions → Publish zheatmap**, choose **Run workflow** on `main`. Subsequent pushes to `main` deploy automatically.

The workflow builds and publishes only `dist/`. The production build uses relative asset URLs so it also works under a repository subpath.

## Local development

Use Node.js 24 and run `npm ci`, then `npm run dev`. For a production preview run `npm run build`, then `npm run preview`. Visitors only need a modern browser.
