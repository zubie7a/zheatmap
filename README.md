## Santiago Zubieta
2026

# zheatmap

Map your walks, rides, and runs on one canvas. See which streets you return to, replay years of activity, or turn your routes into artwork for a pen plotter.

![Entire Map Visualization][00]

[00]: images/00_Entire_Map.png "Entire Map Visualization"

[Open zheatmap](https://zubie7a.github.io/zheatmap/)

### Import your Strava export

Drop the original ZIP onto the welcome screen or select the extracted folder containing `activities.csv` and `activities/`. For tracks from other sources, put GPX or FIT files in a folder named `activities` and select it. Gzip-compressed tracks work too. Without the CSV, activities appear as **Unclassified**.

![Strava ZIP and folder import screen][01]

[01]: images/01_Welcome.png "Import a Strava ZIP or folder"

### Explore your activity map

Filter by activity type and date range to compare, for example, where you walk with where you ride. **Most active area** centers the map on the largest group of activity starts within 5 km of a starting point, using only the activities that match your filters.

![Activity routes on a dark map][02]

[02]: images/02_Initial.png "Activity routes over a dark OpenStreetMap basemap"

### Isolate your routes on a transparent background

Choose **Routes only → Transparent** to remove the map. Adjust line color, thickness, and transparency, then save a PNG to layer over another image. The checkerboard marks transparent areas and disappears in the export.

![Routes on a transparent background][03]

[03]: images/03_Transparency.png "Routes on a transparent background"

### Export an SVG for editing or pen plotting

Frame the area you want and choose **Save routes as SVG**. Each visible activity becomes an editable path, clipped at the edges of the view. Paths follow the original direction of travel and appear oldest first. For chronological plotting, turn off path reordering and reversal in your plotter software.

![Exported SVG routes in a vector editor][04]

[04]: images/04_Vector_Export.png "Exported route paths in a vector editor"

### Find a single activity

Browse the activity list by date. Each entry shows a route preview, name, type, distance, and moving time when available. Select an entry to zoom to its route and highlight it in red while keeping nearby tracks visible. Click the map to clear the highlight.

![Selected activity highlighted in red][05]

[05]: images/05_Route_Selection.png "A selected activity highlighted among nearby routes"

### Compare saved routes with recorded activities

If your export includes a `routes/` folder, turn on **Display routes** to see your planned routes alongside the paths you actually took. Open the **Routes** tab to search by name, sort the list, or select a route to zoom in and highlight it in light green. Under **Line style**, you can adjust the color, thickness, and transparency of routes and activities separately.

![Saved routes and recorded activities displayed together on the map][09]

[09]: images/09_Routes_And_Activities.png "Saved routes alongside recorded activities"

### Choose a background color

Under **Routes only**, select **Solid color** and pick a background for your PNG. Try thin, pale lines over a dark fill to bring out the shape of the street network.

![Routes on a custom dark background][06]

[06]: images/06_Background_Color.png "Routes on a custom dark background"

If you select "Transparent" and press Save PNG, then the image will be saved with transparency.

![Routes on a transparent background][08]

[08]: images/08_Transparent.png "Routes on a transparent background"

### Replay your activity history

Open **Date range** and select **Animate** to watch routes appear in chronological order. Leave both dates blank to replay your entire history, or choose a shorter period and an activity type. **Reset** returns to the full selection.

![Animation of routes appearing in chronological order][07]

[07]: images/07_Animation.gif "Activity history unfolding over time"

[Watch the original recording (MOV)](images/07_Animation.mov)

## Privacy

Your browser reads the export locally. Reloading clears the map, so you'll need to select your files again. OpenStreetMap receives tile requests for the areas you view.

zheatmap is an independent project, unaffiliated with and not endorsed by Strava. It requires no sign-in and uses no Strava APIs.

## Run locally

With Node.js 24 installed, run these commands from the repository root:

```sh
npm ci
npm run dev
```

To preview the production build, run `npm run build` followed by `npm run preview`.
