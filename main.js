/* =========================================
   SCORM Handeling
   ========================================= */
let isScormConnected = false;

document.addEventListener('DOMContentLoaded', () => {
    if (!window.pipwerks || !pipwerks.SCORM) {
        console.warn('[SCORM] Wrapper not found.');
        return;
    }
    
    isScormConnected=pipwerks.SCORM.init();
    if(!isScormConnected){
        console.error('[SCORM] init() failed.');
        return;
    }
    
    fetchLearnerData();    
    
});

function fetchLearnerData() {
    if(isScormConnected){
        const learnerName=pipwerks.SCORM.get('cmi.core.student_name')||'';
        const learnerId = pipwerks.SCORM.get('cmi.core.student_id') || '';
        const status = pipwerks.SCORM.get('cmi.core.lesson_status') || '';
        const score = pipwerks.SCORM.get('cmi.core.score.raw') || '';


        console.log('--- SCORM Learner Data ---');
        console.log('Name = ' + learnerName);
        console.log('ID = ' + learnerId);
        console.log('Status = ' + status);
        console.log('Score = ' + score);
        console.log('---------------------------');
        
        const nameEle=document.getElementById('learner-name');
        if(nameEle && learnerName){
            nameEle.textContent=learnerName;
        }        
        
    }
}


window.addEventListener('beforeunload', saveAndCloseConnection);
function saveAndCloseConnection() {
    if(isScormConnected){
        pipwerks.SCORM.save();
        pipwerks.SCORM.quit();
    }
}

function sentInteractionsBatchToLMS(interactions){
    if(isScormConnected){
        if (!Array.isArray(interactions) || interactions.length === 0){
            return;
        }
        
        const scorm=pipwerks.SCORM;
        let i=parseInt(scorm.get('cmi.interactions._count')||'0',10);
        if(!Number.isFinite(i)) i=0;
        
        interactions.forEach((it)=>{
            const base=`cmi.interactions.${i}`;
            scorm.set(`${base}.id`, it.id);
            scorm.set(`${base}.type`, it.type);
            scorm.set(`${base}.student_response`, it.student_response);
            scorm.set(`${base}.result`, it.result);
            scorm.set(`${base}.correct_responses.0.pattern`, it.correct_responses);
            i+=1;
        });
        
        scorm.save();       
        
    }
}

function finalizeAndCloseLMSConnection() {
    if(isScormConnected){
        setFinalizeDisabled(true);

        if (!Array.isArray(interactionsBatch) || interactionsBatch.length === 0) {
            console.warn('[Finalize] No interactions batch found. Run the check step first.');
            return;
        } 
        
        showModal('modal-submit');
        
        const interactions=interactionsBatch;
        const score=calculateFinalScore(interactions);
        
        pipwerks.SCORM.set('cmi.core.score.raw', String(score));
        pipwerks.SCORM.set('cmi.core.score.min', '0');
        pipwerks.SCORM.set('cmi.core.score.max', '100');
        
        const passingScore=60;
        let status='completed';
        if(score>=passingScore){
            status='passed';
        } else{
            status='failed';
        }
        pipwerks.SCORM.set('cmi.core.lesson_status',status);
        pipwerks.SCORM.save();

        pipwerks.SCORM.set('cmi.core.exit', 'logout');
        pipwerks.SCORM.save();

        setTimeout(() => {
            pipwerks.SCORM.quit();

            // Flip modal content to success (no second modal involved)
            document.getElementById('modal-submit').querySelector('#state-loading').classList.add('d-none');
            document.getElementById('modal-submit').querySelector('#state-success').classList.remove('d-none');


        }, 150);
        
        
        
    }
    
}

/* =========================================
 Search functionality
  ========================================= */

document.addEventListener('DOMContentLoaded', () => {
    const searchInput = document.getElementById('searchInput');
    const searchBtn = document.getElementById('searchBtn');
    const unitCards = document.querySelectorAll('.unit-card');

    // Search on input change
    if (searchInput) {
        searchInput.addEventListener('input', performSearch);
        searchBtn.addEventListener('click', performSearch);
    }

    function performSearch() {
        const searchTerm = searchInput.value.toLowerCase().trim();

        unitCards.forEach(card => {
            // Get the unit name (title)
            const unitName = card.getAttribute('data-unit-name').toLowerCase();
            
            // Get the unit description (from the card-text element)
            const unitDescription = card.querySelector('.card-text');
            const descriptionText = unitDescription ? unitDescription.textContent.toLowerCase() : '';
            
            // Combine title and description for search
            const fullText = unitName + ' ' + descriptionText;
            
            if (searchTerm === '' || fullText.includes(searchTerm)) {
                card.style.display = 'block';
            } else {
                card.style.display = 'none';
            }
        });
    }
});

/* =========================================
 Quiz validation, grading, feedback
  ========================================= */
let form;
//Batch saves all the interactions for sanding and grading
let interactionsBatch = [];

document.addEventListener('DOMContentLoaded', () => {
    form = document.getElementById('quiz-form');
    if (!form) return;

    form.addEventListener('submit', handleQuizSubmit);
    form.addEventListener('reset', handleQuizReset);
    // Enable the finalize button after changes
    form.addEventListener('input', () => setFinalizeDisabled(false));
    form.addEventListener('change', () => setFinalizeDisabled(false));

    // Attach the finalize button - now it validates AND submits
    const btnFinalize = document.getElementById('btn-finalize');
    if (btnFinalize) {
        btnFinalize.addEventListener('click', handleFinalize);
    }
});


function handleQuizSubmit(e) {
    e.preventDefault();
    // This function is no longer used - form.submit is not called
}

// New function: Handle finalize button click
function handleFinalize(e) {
    e.preventDefault();
    
    // First: make sure everything required is answered
    if (!allRequiredAnswered()) return;
    
    // Then check quiz, show feedback & collect interactions
    const interactions = checkQuiz();
    console.log(interactions);
    
    // Send to LMS
    sentInteractionsBatchToLMS(interactions);
    
    // Scroll to the first question with small offset 
    const firstQuestion = form.querySelector('article');
    if (firstQuestion) {
        const y = firstQuestion.getBoundingClientRect().top + window.pageYOffset - 120;
        window.scrollTo({top: y, behavior: 'smooth'});
    }
    
    // Finalize and close LMS connection
    finalizeAndCloseLMSConnection();
}


// checkQuiz per question
function checkQuiz() {
    // Batch saves all the interactions for sending
    interactionsBatch = [];

    // Q1: text input
    (function () {
        const article = document.getElementById('q1-title')?.closest('article');
        if (!article) return;

        const val = form.q1?.value || '';
        const ok = val.trim().length > 0;

        interactionsBatch.push({
            id: 'Q1_learner_name',
            type: 'fill-in',
            student_response: val,
            result: ok ? 'correct' : 'wrong',
            correct_responses: ['name provided']
        });
    })();

    // Q2: email input
    (function () {
        const article = document.getElementById('q2-title')?.closest('article');
        if (!article) return;

        const val = form.q2?.value || '';
        const ok = val.includes('@') && val.length > 5;

        interactionsBatch.push({
            id: 'Q2_learner_email',
            type: 'fill-in',
            student_response: val,
            result: ok ? 'correct' : 'wrong',
            correct_responses: ['valid email']
        });
    })();

    // Q3: radio choice
    (function () {
        const article = document.getElementById('q3-title')?.closest('article');
        if (!article) return;

        const chosen = form.querySelector('input[name="q3"]:checked');
        const ok = !!chosen;

        const selectedText = getChosenRadioText(article, 'q3');
        interactionsBatch.push({
            id: 'Q3_important_principle',
            type: 'choice',
            student_response: selectedText,
            result: 'neutral',
            correct_responses: ['any choice accepted']
        });
    })();

    return interactionsBatch;
}


function handleQuizReset(e) {
    const f = e.currentTarget;
    // Allow native reset to clear fields first, then remove feedback
    setTimeout(() => clearAllFeedback(f), 0);
    // disable the final submission button
    setFinalizeDisabled(false);
}


/* =========================================
   Helpers
   ========================================= */

// Create/clear feedback block inside a question <article>
function setFeedback(article, isCorrect, message, details, noPrefix = false) {
    // wipe previous state
    article.classList.remove('is-correct', 'is-incorrect');
    const prev = article.querySelector('.q-feedback');
    if (prev) prev.remove();

    // add feedback container
    const wrap = document.createElement('div');
    wrap.className = 'q-feedback';
    wrap.setAttribute('role', 'status');
    wrap.setAttribute('aria-live', 'polite');

    const alert = document.createElement('div');
    alert.className = 'alert ' + (isCorrect ? 'alert-success' : 'alert-danger') + ' mb-0';
    const TEXT_OK = 'מעולה — תשובה תקינה.';
    const TEXT_ERR = 'לא מדויק — ראו הסבר:';

    // choose message format
    const prefix = noPrefix ? '' : `<strong>${isCorrect ? TEXT_OK : TEXT_ERR}</strong> `;
    alert.innerHTML = `${prefix}${message || ''}${details ? `<div class="mt-1 small text-muted">${details}</div>` : ''}`;

    wrap.appendChild(alert);
    article.appendChild(wrap);

    // color the card border
    article.classList.add(isCorrect ? 'is-correct' : 'is-incorrect');
}


// Clear all feedback (used on reset or before re-check)
function clearAllFeedback() {
    form.querySelectorAll('article').forEach(a => {
        a.classList.remove('is-correct', 'is-incorrect');
        const fb = a.querySelector('.q-feedback');
        if (fb) fb.remove();
    });
}

// Validate required fields; if invalid, let browser show built-in bubbles
function allRequiredAnswered() {
    if (form.checkValidity()) return true;
    // Focus first invalid
    const firstInvalid = form.querySelector(':invalid');
    if (firstInvalid) firstInvalid.focus({preventScroll: false});
    form.reportValidity();
    return false;
}

// Returns the visible label text for a chosen radio in a given <article>
function getChosenRadioText(articleEl, name) {
    const input = articleEl.querySelector(`input[name="${name}"]:checked`);
    if (!input) return '';
    const label = articleEl.querySelector(`label[for="${input.id}"]`);
    return label ? label.textContent.trim() : '';
}


// Enable/disable the final submission button
function setFinalizeDisabled(isDisabled) {
    const btn = document.getElementById('btn-finalize');
    if (!btn) return;
    if (isDisabled) {
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
    } else {
        btn.disabled = false;
        btn.removeAttribute('aria-disabled');
    }
}


// Function to calculate the final grade while ignoring ungraded questions
function calculateFinalScore(interactions) {
    // Compute score 0..100 from the latest graded batch (ignore neutral items like Q6)    
    if (!Array.isArray(interactions) || !interactions.length) return 0;
    // Count only items that were graded as correct/wrong (exclude neutral)
    const graded = interactions.filter(it => it && (it.result === 'correct' || it.result === 'wrong'));
    const total = graded.length;
    const correct = graded.reduce((acc, it) => acc + (it.result === 'correct' ? 1 : 0), 0);
    const score = total > 0 ? Math.round((correct / total) * 100) : 0;
    return score;
}


function setCheckDisabled(isDisabled) {
    const btn = document.getElementById('btn-check');
    if (!btn) return;
    btn.disabled = !!isDisabled;
    if (isDisabled) btn.setAttribute('aria-disabled', 'true');
    else btn.removeAttribute('aria-disabled');
}


// Modal helpers 
function showModal(id) {
    if (!window.bootstrap) return;
    const el = document.getElementById(id);
    if (!el) return;
    const inst = bootstrap.Modal.getOrCreateInstance(el);
    inst.show();
}