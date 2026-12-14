export enum TaskTemplateCategory {
    WRITING = 'writing',
    RESEARCH = 'research',
    CODING = 'coding',
    ANALYSIS = 'analysis',
    COMMUNICATION = 'communication',
    TESTING = 'testing',
    OPERATIONS = 'operations',
    CREATIVE = 'creative',
}

export interface TaskTemplate {
    id: string
    title: string
    prompt: string
    category: TaskTemplateCategory
    personaId: string
    icon: string
}

export const TASK_TEMPLATES: TaskTemplate[] = [
    // --- Writing ---
    {
        id: 'write-blog-post',
        title: 'Write a blog post',
        prompt: 'Help me write an engaging blog post on a topic I\'ll describe.',
        category: TaskTemplateCategory.WRITING,
        personaId: 'content_writer',
        icon: 'FileText',
    },
    {
        id: 'draft-email',
        title: 'Draft a professional email',
        prompt: 'Help me draft a professional email for a specific situation.',
        category: TaskTemplateCategory.WRITING,
        personaId: 'executive_assistant',
        icon: 'Mail',
    },
    {
        id: 'write-marketing-copy',
        title: 'Write marketing copy',
        prompt: 'Write marketing copy for a specific channel and audience I\'ll describe.',
        category: TaskTemplateCategory.WRITING,
        personaId: 'marketing_strategist',
        icon: 'Megaphone',
    },
    {
        id: 'edit-writing',
        title: 'Edit & improve my writing',
        prompt: 'Review and edit my writing for clarity, tone, and impact.',
        category: TaskTemplateCategory.WRITING,
        personaId: 'content_writer',
        icon: 'Pencil',
    },

    // --- Research ---
    {
        id: 'deep-research',
        title: 'Research a topic in depth',
        prompt: 'Conduct in-depth research on a topic and provide a structured summary with sources.',
        category: TaskTemplateCategory.RESEARCH,
        personaId: 'researcher',
        icon: 'Search',
    },
    {
        id: 'competitive-analysis',
        title: 'Competitive analysis',
        prompt: 'Write a competitive analysis comparing key market competitors in a space I\'ll describe.',
        category: TaskTemplateCategory.RESEARCH,
        personaId: 'researcher',
        icon: 'BarChart3',
    },
    {
        id: 'summarize-document',
        title: 'Summarize a document',
        prompt: 'Summarize a research paper or article, highlighting key findings and implications.',
        category: TaskTemplateCategory.RESEARCH,
        personaId: 'researcher',
        icon: 'FileSearch',
    },

    // --- Coding ---
    {
        id: 'review-code',
        title: 'Review my code',
        prompt: 'Review my recent code changes and suggest improvements for quality, performance, and maintainability.',
        category: TaskTemplateCategory.CODING,
        personaId: 'developer',
        icon: 'Code2',
    },
    {
        id: 'debug-issue',
        title: 'Debug an issue',
        prompt: 'Help me debug an issue I\'m experiencing in my code. I\'ll describe the symptoms.',
        category: TaskTemplateCategory.CODING,
        personaId: 'developer',
        icon: 'Bug',
    },
    {
        id: 'write-function',
        title: 'Write a function',
        prompt: 'Help me write a function or module. I\'ll describe what it needs to do.',
        category: TaskTemplateCategory.CODING,
        personaId: 'developer',
        icon: 'Braces',
    },
    {
        id: 'system-design',
        title: 'Design a system',
        prompt: 'Help me design a system architecture for a project I\'ll describe.',
        category: TaskTemplateCategory.CODING,
        personaId: 'solutions_architect',
        icon: 'Network',
    },

    // --- Testing ---
    {
        id: 'write-tests',
        title: 'Write test cases',
        prompt: 'Help me write comprehensive test cases for a feature I\'ll describe.',
        category: TaskTemplateCategory.TESTING,
        personaId: 'qa_engineer',
        icon: 'TestTube2',
    },
    {
        id: 'create-test-plan',
        title: 'Create a test plan',
        prompt: 'Create a test plan for an upcoming release or feature.',
        category: TaskTemplateCategory.TESTING,
        personaId: 'qa_engineer',
        icon: 'ClipboardCheck',
    },

    // --- Analysis ---
    {
        id: 'analyze-data',
        title: 'Analyze data',
        prompt: 'Help me analyze a dataset and extract meaningful insights.',
        category: TaskTemplateCategory.ANALYSIS,
        personaId: 'data_analyst',
        icon: 'LineChart',
    },
    {
        id: 'create-report',
        title: 'Create a report',
        prompt: 'Help me create a data-driven report with visualizations and recommendations.',
        category: TaskTemplateCategory.ANALYSIS,
        personaId: 'data_analyst',
        icon: 'FileBarChart',
    },
    {
        id: 'review-financials',
        title: 'Review financials',
        prompt: 'Help me review financial statements and identify key trends or concerns.',
        category: TaskTemplateCategory.ANALYSIS,
        personaId: 'accountant',
        icon: 'DollarSign',
    },

    // --- Communication ---
    {
        id: 'meeting-agenda',
        title: 'Create meeting agenda',
        prompt: 'Help me create a structured meeting agenda with objectives and talking points.',
        category: TaskTemplateCategory.COMMUNICATION,
        personaId: 'executive_assistant',
        icon: 'Calendar',
    },
    {
        id: 'status-update',
        title: 'Write status update',
        prompt: 'Help me write a project status update for stakeholders.',
        category: TaskTemplateCategory.COMMUNICATION,
        personaId: 'project_manager',
        icon: 'ClipboardList',
    },
    {
        id: 'customer-response',
        title: 'Draft support response',
        prompt: 'Help me draft a professional customer support response to a complaint or inquiry.',
        category: TaskTemplateCategory.COMMUNICATION,
        personaId: 'customer_support',
        icon: 'MessageSquare',
    },

    // --- Operations ---
    {
        id: 'ci-cd-pipeline',
        title: 'Set up CI/CD pipeline',
        prompt: 'Help me set up or improve a CI/CD pipeline for my project.',
        category: TaskTemplateCategory.OPERATIONS,
        personaId: 'devops',
        icon: 'GitBranch',
    },
    {
        id: 'security-audit',
        title: 'Security audit',
        prompt: 'Help me conduct a security review of my application or infrastructure.',
        category: TaskTemplateCategory.OPERATIONS,
        personaId: 'security_engineer',
        icon: 'Shield',
    },
    {
        id: 'troubleshoot-infra',
        title: 'Troubleshoot infrastructure',
        prompt: 'Help me troubleshoot an infrastructure issue I\'m experiencing.',
        category: TaskTemplateCategory.OPERATIONS,
        personaId: 'devops',
        icon: 'Server',
    },

    // --- Creative ---
    {
        id: 'campaign-strategy',
        title: 'Plan a marketing campaign',
        prompt: 'Help me plan a marketing campaign strategy including channels, messaging, and timeline.',
        category: TaskTemplateCategory.CREATIVE,
        personaId: 'marketing_strategist',
        icon: 'Rocket',
    },
    {
        id: 'design-review',
        title: 'Review my design',
        prompt: 'Review my design and provide feedback on usability, accessibility, and visual hierarchy.',
        category: TaskTemplateCategory.CREATIVE,
        personaId: 'ux_designer',
        icon: 'Palette',
    },
    {
        id: 'create-wireframe',
        title: 'Plan a wireframe',
        prompt: 'Help me plan a wireframe or mockup for a UI I\'ll describe.',
        category: TaskTemplateCategory.CREATIVE,
        personaId: 'ux_designer',
        icon: 'Layout',
    },
]

export const TEMPLATE_CATEGORY_LABELS: Record<TaskTemplateCategory, string> = {
    [TaskTemplateCategory.WRITING]: 'Writing',
    [TaskTemplateCategory.RESEARCH]: 'Research',
    [TaskTemplateCategory.CODING]: 'Coding',
    [TaskTemplateCategory.ANALYSIS]: 'Analysis',
    [TaskTemplateCategory.COMMUNICATION]: 'Communication',
    [TaskTemplateCategory.TESTING]: 'Testing',
    [TaskTemplateCategory.OPERATIONS]: 'Operations',
    [TaskTemplateCategory.CREATIVE]: 'Creative',
}
