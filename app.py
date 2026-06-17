import os
import re
import ssl
import urllib.request
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request
from bs4 import BeautifulSoup

# Bypass SSL verification globally for feed fetching (common issue on macOS python installations)
try:
    ssl._create_default_https_context = ssl._create_unverified_context
except AttributeError:
    pass

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache for parsed release notes
cache = {
    "data": None,
    "last_updated": None
}

def parse_html_content(html, date_str, main_link, entry_id):
    if not html:
        return []
        
    soup = BeautifulSoup(html, 'html.parser')
    updates = []
    
    current_type = "Update"
    current_elements = []
    
    # Release notes are structured like:
    # <h3>Type</h3>
    # <p>Description...</p>
    # <ul>...</ul>
    for child in soup.contents:
        if child.name == 'h3':
            if current_elements:
                updates.append(create_update_item(current_type, current_elements, date_str, main_link, entry_id, len(updates)))
                current_elements = []
            current_type = child.get_text().strip()
        elif child.name is not None:
            current_elements.append(child)
            
    if current_elements or current_type != "Update":
        updates.append(create_update_item(current_type, current_elements, date_str, main_link, entry_id, len(updates)))
        
    return updates

def create_update_item(update_type, elements, date_str, main_link, entry_id, index):
    # Keep the HTML content
    content_html = "".join(str(el) for el in elements)
    
    # Generate plaintext summary for Tweet composer (extract text from elements)
    text_content = ""
    for el in elements:
        text_content += el.get_text() + " "
    
    # Clean whitespace
    text_content = re.sub(r'\s+', ' ', text_content).strip()
    
    # ID for front-end selection and tracking
    # Safe fallback if entry_id is missing or doesn't have a hash
    anchor = entry_id.split('#')[-1] if '#' in entry_id else date_str.replace(" ", "_")
    sub_id = f"{anchor}_{index}"
    
    # Link pointing directly to the date heading on the GCP docs page
    specific_link = main_link
    if '#' not in specific_link and anchor:
        specific_link = f"{specific_link}#{anchor}"

    return {
        "id": sub_id,
        "date": date_str,
        "type": update_type,
        "content_html": content_html,
        "text_summary": text_content,
        "link": specific_link
    }

def fetch_feed():
    try:
        req = urllib.request.Request(FEED_URL, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=10) as response:
            xml_content = response.read()
            
        root = ET.fromstring(xml_content)
        namespace = {'atom': 'http://www.w3.org/2005/Atom'}
        
        entries = []
        for entry in root.findall('atom:entry', namespace):
            title_el = entry.find('atom:title', namespace)
            updated_el = entry.find('atom:updated', namespace)
            link_el = entry.find('atom:link', namespace)
            id_el = entry.find('atom:id', namespace)
            content_el = entry.find('atom:content', namespace)
            
            date_str = title_el.text.strip() if title_el is not None else ""
            entry_id = id_el.text.strip() if id_el is not None else ""
            
            href = ""
            if link_el is not None:
                href = link_el.attrib.get('href', '')
            if not href and entry_id:
                # Build fallback URL
                anchor = entry_id.split('#')[-1] if '#' in entry_id else ""
                href = f"https://docs.cloud.google.com/bigquery/docs/release-notes#{anchor}"
                
            content_html = content_el.text if content_el is not None else ""
            
            # Parse sub-updates (e.g. features, issues, changes listed under the same day)
            day_updates = parse_html_content(content_html, date_str, href, entry_id)
            entries.extend(day_updates)
            
        return entries
    except Exception as e:
        print(f"Error fetching/parsing feed: {e}")
        raise e

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/notes')
def get_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    
    if force_refresh or cache["data"] is None:
        try:
            data = fetch_feed()
            cache["data"] = data
            return jsonify({"status": "success", "source": "network", "data": data})
        except Exception as e:
            # Fallback to cache if request fails
            if cache["data"] is not None:
                return jsonify({
                    "status": "partial_success", 
                    "source": "cache_fallback", 
                    "error": str(e), 
                    "data": cache["data"]
                })
            return jsonify({"status": "error", "message": str(e)}), 500
            
    return jsonify({"status": "success", "source": "cache", "data": cache["data"]})

if __name__ == '__main__':
    # Running on port 5001 to avoid conflicts with 5000 which is sometimes used on macOS
    app.run(debug=True, port=5001)
