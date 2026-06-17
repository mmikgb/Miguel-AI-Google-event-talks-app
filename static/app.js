/**
 * BigQuery Release Notes Explorer
 * Vanilla JavaScript Frontend Logic
 */

document.addEventListener('DOMContentLoaded', () => {
    // State management
    let releaseNotes = [];
    let activeFilters = {
        search: '',
        type: 'all'
    };
    let selectedNote = null;

    // DOM Elements
    const refreshBtn = document.getElementById('refresh-btn');
    const refreshIcon = document.getElementById('refresh-icon');
    const updateStatus = document.getElementById('update-status');
    const searchInput = document.getElementById('search-input');
    const clearSearchBtn = document.getElementById('clear-search');
    const filterChips = document.getElementById('filter-chips');
    const notesList = document.getElementById('notes-list');
    const loadingState = document.getElementById('loading-state');
    const errorState = document.getElementById('error-state');
    const errorMessage = document.getElementById('error-message');
    const emptyState = document.getElementById('empty-state');
    const retryBtn = document.getElementById('retry-btn');

    // Composer DOM Elements
    const composerCard = document.getElementById('composer-card');
    const composerIdle = document.getElementById('composer-idle');
    const composerActive = document.getElementById('composer-active');
    const composerTypeBadge = document.getElementById('composer-type-badge');
    const composerDate = document.getElementById('composer-date');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const charCountEl = document.getElementById('char-count');
    const tagBq = document.getElementById('tag-bq');
    const tagGcp = document.getElementById('tag-gcp');
    const tagData = document.getElementById('tag-data');
    const copyTweetBtn = document.getElementById('copy-tweet-btn');
    const tweetBtn = document.getElementById('tweet-btn');
    const composerLink = document.getElementById('composer-link');
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');

    // Fetch release notes
    async function fetchNotes(forceRefresh = false) {
        setLoading(true);
        updateStatus.className = 'status-badge status-syncing';
        updateStatus.textContent = 'Syncing...';

        try {
            const url = forceRefresh ? '/api/notes?refresh=true' : '/api/notes';
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const result = await response.json();
            
            if (result.status === 'error') {
                throw new Error(result.message);
            }

            releaseNotes = result.data || [];
            
            // Render
            applyFiltersAndRender();
            
            // Update Sync Status
            updateStatus.className = 'status-badge status-synced';
            updateStatus.textContent = 'Synced';
            
            // Re-select previously selected note if it still exists
            if (selectedNote) {
                const stillExists = releaseNotes.find(n => n.id === selectedNote.id);
                if (stillExists) {
                    selectNote(stillExists);
                } else {
                    deselectNote();
                }
            }
        } catch (error) {
            console.error('Error fetching release notes:', error);
            showError(error.message);
        } finally {
            setLoading(false);
        }
    }

    // Set loading states
    function setLoading(isLoading) {
        if (isLoading) {
            refreshBtn.classList.add('loading');
            loadingState.style.display = 'flex';
            notesList.style.display = 'none';
            errorState.style.display = 'none';
            emptyState.style.display = 'none';
        } else {
            refreshBtn.classList.remove('loading');
            loadingState.style.display = 'none';
        }
    }

    // Show error state
    function showError(message) {
        errorMessage.textContent = message || 'Could not load release notes feed. Please try again.';
        errorState.style.display = 'flex';
        notesList.style.display = 'none';
        emptyState.style.display = 'none';
        updateStatus.className = 'status-badge';
        updateStatus.textContent = 'Sync Error';
    }

    // Filter type badge mappings
    function getBadgeClass(type) {
        const cleanType = type.toLowerCase();
        if (cleanType.includes('feature')) return 'badge-feature';
        if (cleanType.includes('announcement')) return 'badge-announcement';
        if (cleanType.includes('issue')) return 'badge-issue';
        if (cleanType.includes('change')) return 'badge-change';
        if (cleanType.includes('deprecation')) return 'badge-deprecation';
        return 'badge-generic';
    }

    // Render notes to DOM
    function renderNotes(notes) {
        notesList.innerHTML = '';
        
        if (notes.length === 0) {
            emptyState.style.display = 'flex';
            notesList.style.display = 'none';
            return;
        }

        emptyState.style.display = 'none';
        notesList.style.display = 'flex';

        notes.forEach(note => {
            const card = document.createElement('div');
            card.className = `note-card ${selectedNote && selectedNote.id === note.id ? 'selected' : ''}`;
            card.dataset.id = note.id;
            
            const badgeClass = getBadgeClass(note.type);
            
            card.innerHTML = `
                <div class="card-meta">
                    <div class="card-badges">
                        <span class="badge ${badgeClass}">${note.type}</span>
                    </div>
                    <span class="card-date">${note.date}</span>
                </div>
                <div class="card-body">
                    ${note.content_html}
                </div>
                <div class="card-actions">
                    <button class="card-action-btn copy-link-action" data-link="${note.link}">
                        <i class="fa-regular fa-bookmark"></i> Copy Link
                    </button>
                    <button class="card-action-btn tweet-action">
                        <i class="fa-brands fa-x-twitter"></i> Tweet Update
                    </button>
                </div>
            `;

            // Card click behavior (select note)
            card.addEventListener('click', (e) => {
                // Ignore click if user clicked an anchor link or action button directly
                if (e.target.tagName === 'A' || e.target.closest('a') || e.target.closest('.card-action-btn')) {
                    return;
                }
                selectNote(note);
            });

            // Tweet action button click
            card.querySelector('.tweet-action').addEventListener('click', (e) => {
                e.stopPropagation();
                selectNote(note);
                // Scroll composer into view on mobile
                if (window.innerWidth <= 1024) {
                    composerCard.scrollIntoView({ behavior: 'smooth' });
                }
            });

            // Copy Link button click
            card.querySelector('.copy-link-action').addEventListener('click', (e) => {
                e.stopPropagation();
                const link = e.target.closest('.copy-link-action').dataset.link;
                navigator.clipboard.writeText(link).then(() => {
                    showToast('Link copied to clipboard!');
                }).catch(err => {
                    console.error('Could not copy link:', err);
                });
            });

            notesList.appendChild(card);
        });
    }

    // Filter and Search logic
    function applyFiltersAndRender() {
        let filtered = [...releaseNotes];

        // Apply type filter
        if (activeFilters.type !== 'all') {
            filtered = filtered.filter(note => note.type.toLowerCase() === activeFilters.type.toLowerCase());
        }

        // Apply search query filter
        if (activeFilters.search.trim() !== '') {
            const query = activeFilters.search.toLowerCase().trim();
            filtered = filtered.filter(note => {
                return (
                    note.type.toLowerCase().includes(query) ||
                    note.date.toLowerCase().includes(query) ||
                    note.text_summary.toLowerCase().includes(query)
                );
            });
        }

        renderNotes(filtered);
    }

    // Select note for Composer
    function selectNote(note) {
        selectedNote = note;
        
        // Highlight active card
        document.querySelectorAll('.note-card').forEach(card => {
            if (card.dataset.id === note.id) {
                card.classList.add('selected');
            } else {
                card.classList.remove('selected');
            }
        });

        // Toggle Composer panels
        composerIdle.style.display = 'none';
        composerActive.style.display = 'flex';
        composerCard.classList.add('has-content');

        // Set type and date
        composerTypeBadge.className = `selected-badge ${getBadgeClass(note.type)}`;
        composerTypeBadge.textContent = note.type;
        composerDate.textContent = note.date;

        // Populate Draft Tweet Textarea
        // Auto-format tweet template based on character limits
        // Twitter counts any URL as 23 characters.
        // We calculate remaining room for description.
        const headerText = `[BigQuery ${note.type}] `;
        const footerHashtags = getHashtagsString();
        // Base overhead = Header length + Double spacing + Hashtag string + newline + URL placeholder (23 chars)
        const overheadLength = headerText.length + 4 + footerHashtags.length + 23;
        const maxDescriptionLength = 280 - overheadLength;

        let description = note.text_summary;
        if (description.length > maxDescriptionLength) {
            description = description.substring(0, maxDescriptionLength - 3) + '...';
        }

        tweetTextarea.value = `${headerText}${description}`;
        
        // Populate link
        composerLink.href = note.link;
        composerLink.querySelector('.url-text').textContent = note.link;

        updateTweetComposerState();
    }

    function deselectNote() {
        selectedNote = null;
        composerIdle.style.display = 'flex';
        composerActive.style.display = 'none';
        composerCard.classList.remove('has-content');
        document.querySelectorAll('.note-card').forEach(card => card.classList.remove('selected'));
    }

    // Build the hashtag string from checked tags
    function getHashtagsString() {
        const tags = [];
        if (tagBq.checked) tags.push('#BigQuery');
        if (tagGcp.checked) tags.push('#GoogleCloud');
        if (tagData.checked) tags.push('#DataEngineering');
        return tags.join(' ');
    }

    // Update character counters and URL references dynamically
    function updateTweetComposerState() {
        if (!selectedNote) return;

        const text = tweetTextarea.value;
        const hashtags = getHashtagsString();
        
        // Twitter (X) counts all URLs as 23 characters
        // Character count = text len + space/newlines + hashtags len + space/newlines + 23
        let totalCount = text.length;
        if (hashtags) {
            totalCount += 2; // For double newline before hashtags
            totalCount += hashtags.length;
        }
        totalCount += 2; // For newline before URL
        totalCount += 23; // Fixed Twitter URL shortening count

        charCountEl.textContent = totalCount;

        // Styling indicators based on limit
        if (totalCount > 280) {
            charCountEl.className = 'danger';
            tweetBtn.classList.add('disabled');
            tweetBtn.style.pointerEvents = 'none';
            tweetBtn.style.opacity = '0.5';
        } else if (totalCount > 250) {
            charCountEl.className = 'warning';
            tweetBtn.classList.remove('disabled');
            tweetBtn.style.pointerEvents = 'auto';
            tweetBtn.style.opacity = '1';
        } else {
            charCountEl.className = '';
            tweetBtn.classList.remove('disabled');
            tweetBtn.style.pointerEvents = 'auto';
            tweetBtn.style.opacity = '1';
        }

        // Build Twitter Intent URL
        const fullTweetText = `${text}${hashtags ? '\n\n' + hashtags : ''}\n${selectedNote.link}`;
        tweetBtn.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(fullTweetText)}`;
    }

    // Copy tweet content to clipboard
    function copyTweetToClipboard() {
        if (!selectedNote) return;
        
        const text = tweetTextarea.value;
        const hashtags = getHashtagsString();
        const fullTweetText = `${text}${hashtags ? '\n\n' + hashtags : ''}\n${selectedNote.link}`;

        navigator.clipboard.writeText(fullTweetText).then(() => {
            showToast('Tweet copied to clipboard!');
        }).catch(err => {
            console.error('Could not copy tweet text:', err);
        });
    }

    // Toast Notification utility
    function showToast(message) {
        toastMessage.textContent = message;
        toast.classList.add('show');
        setTimeout(() => {
            toast.classList.remove('show');
        }, 3000);
    }

    /* ==========================================================================
       Event Listeners
       ========================================================================== */

    // Refresh Release Notes
    refreshBtn.addEventListener('click', () => fetchNotes(true));
    retryBtn.addEventListener('click', () => fetchNotes(true));

    // Search input handlers
    searchInput.addEventListener('input', (e) => {
        const val = e.target.value;
        activeFilters.search = val;
        
        if (val.trim() !== '') {
            clearSearchBtn.style.display = 'block';
        } else {
            clearSearchBtn.style.display = 'none';
        }
        
        applyFiltersAndRender();
    });

    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        activeFilters.search = '';
        clearSearchBtn.style.display = 'none';
        applyFiltersAndRender();
        searchInput.focus();
    });

    // Filter Chips
    filterChips.addEventListener('click', (e) => {
        if (!e.target.classList.contains('chip')) return;
        
        // Toggle active styles
        filterChips.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
        e.target.classList.add('active');

        activeFilters.type = e.target.dataset.type;
        applyFiltersAndRender();
    });

    // Tweet text field edit updates count
    tweetTextarea.addEventListener('input', updateTweetComposerState);

    // Hashtag toggles
    tagBq.addEventListener('change', updateTweetComposerState);
    tagGcp.addEventListener('change', updateTweetComposerState);
    tagData.addEventListener('change', updateTweetComposerState);

    // Clipboard actions
    copyTweetBtn.addEventListener('click', copyTweetToClipboard);

    // Initial Fetch
    fetchNotes(false);
});
