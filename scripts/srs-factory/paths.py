"""Where the SRS Factory finds its state and the agent logs. Both can be set with environment variables."""
import os, re

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
STATE = os.environ.get('SRS_FACTORY_STATE') or REPO + '-run'
PROGRESS = os.path.join(STATE, 'progress.json')
# The changelog posts are in the website's checkout, next to this one.
POSTS = os.environ.get('SRS_FACTORY_POSTS') or os.path.join(os.path.dirname(REPO), 'penpot-ai-wizard', 'content', 'changelog')
# Claude Code keeps the logs of a project in a folder named after its path.
LOGS = os.environ.get('SRS_FACTORY_LOGS') or os.path.join(
    os.path.expanduser('~/.claude/projects'), re.sub(r'[^A-Za-z0-9]', '-', REPO))
